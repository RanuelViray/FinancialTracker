import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { initializeDatabase } from '@/database/migrations';
import { getAccounts } from '@/repositories/account-repository';
import {
  getRecentTransactions,
} from '@/repositories/transaction-repository';
import {
  createFinancialTransaction,
  validateTransactionDraft,
} from '@/services/transaction-service';
import { calculateFinancialSummary } from '@/services/financial-calculations';
import type { AccountDraft, FinancialTransactionDraft } from '@/types/finance';
import { createAccount, archiveAccount } from '@/services/account-service';
import { createSQLiteTestDatabase } from '@/test-utils/SQLiteTestDatabase';
import { runSubmissionOnce } from '@/utils/submission';
import { parseMoneyToCentavos } from '@/utils/currency';

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(),
}));

const uuidGenerator = jest.mocked(randomUUID);
let nextUuid = 1;
let testDatabase: ReturnType<typeof createSQLiteTestDatabase>;
let db: SQLiteDatabase;
let raw: ReturnType<typeof createSQLiteTestDatabase>['raw'];

function accountDraft(
  name: string,
  initialBalanceCentavos: number,
  classification: AccountDraft['classification'] = 'CURRENT',
  accountType: AccountDraft['accountType'] = 'DIGITAL_BANK',
): AccountDraft {
  return {
    name,
    accountType,
    classification,
    initialBalanceCentavos,
    color: '#14532D',
    icon: null,
  };
}

async function createFundedAccount(
  name: string,
  initialBalanceCentavos: number,
  classification: AccountDraft['classification'] = 'CURRENT',
  accountType: AccountDraft['accountType'] = 'DIGITAL_BANK',
) {
  return createAccount(
    db,
    accountDraft(name, initialBalanceCentavos, classification, accountType),
  );
}

function transactionDraft(
  type: FinancialTransactionDraft['type'],
  accountId: string,
  amountCentavos: number | null,
  occurredAt: Date,
  extra: Partial<FinancialTransactionDraft> = {},
): FinancialTransactionDraft {
  return { type, accountId, amountCentavos, occurredAt, ...extra };
}

async function createHistoricalAccount(name: string, balanceCentavos: number) {
  const accountId = uuidGenerator();
  const openingId = uuidGenerator();
  const openedAt = '2020-01-01T00:00:00.000Z';
  await raw.runAsync(
    `INSERT INTO accounts (
      id, name, account_type, classification, color, icon, is_archived,
      created_at, updated_at, archived_at
    ) VALUES (?, ?, 'DIGITAL_BANK', 'CURRENT', '#14532D', NULL, 0, ?, ?, NULL)`,
    accountId,
    name,
    openedAt,
    openedAt,
  );
  await raw.runAsync(
    `INSERT INTO transactions (
      id, type, account_id, related_account_id, amount_centavos,
      occurred_at, created_at, note, category
    ) VALUES (?, 'OPENING_BALANCE', ?, NULL, ?, ?, ?, NULL, NULL)`,
    openingId,
    accountId,
    balanceCentavos,
    openedAt,
    openedAt,
  );
  return accountId;
}

async function insertHistoricalTransaction(
  id: string,
  type: 'ADD' | 'SUBTRACT',
  accountId: string,
  amountCentavos: number,
  occurredAt: string,
  category: string,
): Promise<void> {
  await raw.runAsync(
    `INSERT INTO transactions (
      id, type, account_id, related_account_id, amount_centavos,
      occurred_at, created_at, note, category
    ) VALUES (?, ?, ?, NULL, ?, ?, ?, NULL, ?)`,
    id,
    type,
    accountId,
    amountCentavos,
    occurredAt,
    occurredAt,
    category,
  );
}

describe('financial transaction ledger', () => {
  beforeEach(async () => {
    testDatabase = createSQLiteTestDatabase();
    db = testDatabase.db;
    raw = testDatabase.raw;
    await initializeDatabase(db);
    nextUuid = 1;
    uuidGenerator.mockImplementation(() => {
      const value = nextUuid.toString().padStart(12, '0');
      nextUuid += 1;
      return `00000000-0000-4000-8000-${value}`;
    });
  });

  afterEach(() => {
    testDatabase.close();
  });

  it('calculates the requested PHP scenario from the ledger', async () => {
    const gcash = await createFundedAccount('GCash Current', 100_000);
    const maya = await createFundedAccount('Maya Savings', 200_000, 'SAVINGS');
    const cash = await createFundedAccount('Physical Cash', 50_000, 'PHYSICAL_CASH', 'PHYSICAL_CASH');
    const initial = calculateFinancialSummary(await getAccounts(db));
    expect(initial.overallCentavos).toBe(350_000);

    await createFinancialTransaction(
      db,
      transactionDraft('ADD', gcash.id, 50_000, new Date(gcash.createdAt), {
        category: 'Salary',
      }),
    );
    expect(calculateFinancialSummary(await getAccounts(db)).overallCentavos).toBe(400_000);

    await createFinancialTransaction(
      db,
      transactionDraft('SUBTRACT', cash.id, 20_000, new Date(cash.createdAt), {
        category: 'Food',
      }),
    );
    expect(calculateFinancialSummary(await getAccounts(db)).overallCentavos).toBe(380_000);

    await createFinancialTransaction(
      db,
      transactionDraft('TRANSFER', gcash.id, 30_000, new Date(gcash.createdAt), {
        relatedAccountId: maya.id,
      }),
    );

    const accounts = await getAccounts(db);
    const summary = calculateFinancialSummary(accounts);
    expect(accounts.map(({ name, balanceCentavos }) => [name, balanceCentavos])).toEqual([
      ['GCash Current', 120_000],
      ['Maya Savings', 230_000],
      ['Physical Cash', 30_000],
    ]);
    expect(summary).toMatchObject({
      overallCentavos: 380_000,
      currentCentavos: 120_000,
      savingsCentavos: 230_000,
      physicalCashCentavos: 30_000,
    });

    const recent = await getRecentTransactions(db);
    expect(recent).toHaveLength(3);
    expect(recent.filter((transaction) => transaction.type === 'TRANSFER')).toHaveLength(1);
    expect(recent.find((transaction) => transaction.type === 'TRANSFER')).toMatchObject({
      accountName: 'GCash Current',
      relatedAccountName: 'Maya Savings',
      amountCentavos: 30_000,
    });
  });

  it('supports transfers from savings to current and between physical cash and a bank account', async () => {
    const savings = await createFundedAccount('Savings', 80_000, 'SAVINGS');
    const current = await createFundedAccount('Current', 10_000);
    const cash = await createFundedAccount('Cash', 20_000, 'PHYSICAL_CASH', 'PHYSICAL_CASH');
    const overallBefore = calculateFinancialSummary(await getAccounts(db)).overallCentavos;

    await createFinancialTransaction(
      db,
      transactionDraft('TRANSFER', savings.id, 15_000, new Date(savings.createdAt), {
        relatedAccountId: current.id,
      }),
    );
    await createFinancialTransaction(
      db,
      transactionDraft('TRANSFER', cash.id, 5_000, new Date(cash.createdAt), {
        relatedAccountId: savings.id,
      }),
    );

    const accounts = await getAccounts(db);
    expect(accounts.map((account) => account.balanceCentavos)).toEqual([15_000, 25_000, 70_000]);
    expect(calculateFinancialSummary(accounts).overallCentavos).toBe(overallBefore);
    expect(
      (await getRecentTransactions(db)).filter((transaction) => transaction.type === 'TRANSFER'),
    ).toHaveLength(2);
  });

  it('limits recent activity to five ordinary transactions', async () => {
    const account = await createFundedAccount('Recent activity', 1000);
    for (let index = 0; index < 6; index += 1) {
      await createFinancialTransaction(
        db,
        transactionDraft('ADD', account.id, 100, new Date(account.createdAt), {
          note: `Entry ${index + 1}`,
        }),
      );
    }

    const recent = await getRecentTransactions(db);
    expect(recent).toHaveLength(5);
    expect(recent.every((transaction) => transaction.type === 'ADD')).toBe(true);
  });

  it('rejects insufficient deductions without changing the ledger', async () => {
    const account = await createFundedAccount('Limited balance', 10_000);
    await expect(
      createFinancialTransaction(
        db,
        transactionDraft('SUBTRACT', account.id, 10_001, new Date(account.createdAt)),
      ),
    ).rejects.toThrow('Insufficient available balance');

    expect((await getAccounts(db))[0].balanceCentavos).toBe(10_000);
    expect(await getRecentTransactions(db)).toHaveLength(0);
  });

  it('serializes account openings that would collectively exceed the safe-integer limit', async () => {
    await createFundedAccount('Near maximum', Number.MAX_SAFE_INTEGER - 100);
    const attempts = await Promise.allSettled([
      createAccount(db, accountDraft('First opening', 60)),
      createAccount(db, accountDraft('Second opening', 60)),
    ]);

    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1);
    expect(
      calculateFinancialSummary(await getAccounts(db)).overallCentavos,
    ).toBeLessThanOrEqual(Number.MAX_SAFE_INTEGER);
  });

  it('rejects zero, negative, unsafe, missing, and malformed amounts', async () => {
    const account = await createFundedAccount('Validation', 10_000);
    const now = new Date();
    for (const amount of [null, 0, -1, Number.MAX_SAFE_INTEGER + 1]) {
      expect(
        validateTransactionDraft(transactionDraft('ADD', account.id, amount, now)).amount,
      ).toBeDefined();
    }
    expect(validateTransactionDraft(transactionDraft('ADD', '', 1, now)).account).toBeDefined();
    expect(parseMoneyToCentavos('1.001')).toBeNull();
    expect(parseMoneyToCentavos('-1.00')).toBeNull();
    expect(parseMoneyToCentavos('1,000')).toBeNull();
  });

  it('prevents additions that exceed the supported overall safe-integer range', async () => {
    const account = await createFundedAccount('Maximum balance', Number.MAX_SAFE_INTEGER);
    await expect(
      createFinancialTransaction(
        db,
        transactionDraft('ADD', account.id, 1, new Date(account.createdAt)),
      ),
    ).rejects.toThrow('supported overall balance range');

    expect((await getAccounts(db))[0].balanceCentavos).toBe(Number.MAX_SAFE_INTEGER);
    expect(await getRecentTransactions(db)).toHaveLength(0);
  });

  it('rejects same-account transfers and transfers missing a destination', async () => {
    const account = await createFundedAccount('Transfer source', 10_000);
    const date = new Date(account.createdAt);
    expect(
      validateTransactionDraft(
        transactionDraft('TRANSFER', account.id, 100, date, { relatedAccountId: account.id }),
      ).destination,
    ).toBe('Choose a different destination account.');
    expect(
      validateTransactionDraft(transactionDraft('TRANSFER', account.id, 100, date)).destination,
    ).toBe('Choose a destination account.');

    await expect(
      createFinancialTransaction(
        db,
        transactionDraft('TRANSFER', account.id, 100, date, { relatedAccountId: account.id }),
      ),
    ).rejects.toThrow('different destination account');
  });

  it('rejects archived accounts and transactions before account opening or in the future', async () => {
    const account = await createFundedAccount('Archived cash', 0);
    await archiveAccount(db, account.id);
    await expect(
      createFinancialTransaction(
        db,
        transactionDraft('ADD', account.id, 100, new Date(account.createdAt)),
      ),
    ).rejects.toThrow('Archived accounts');

    const active = await createFundedAccount('Active account', 1000);
    const archivedDestination = await createFundedAccount('Archived destination', 0);
    await archiveAccount(db, archivedDestination.id);
    await expect(
      createFinancialTransaction(
        db,
        transactionDraft('TRANSFER', active.id, 100, new Date(active.createdAt), {
          relatedAccountId: archivedDestination.id,
        }),
      ),
    ).rejects.toThrow('Archived accounts');

    await expect(
      createFinancialTransaction(
        db,
        transactionDraft('ADD', 'missing-account', 100, new Date()),
      ),
    ).rejects.toThrow('no longer exists');

    const beforeOpening = new Date(active.createdAt);
    beforeOpening.setDate(beforeOpening.getDate() - 1);
    await expect(
      createFinancialTransaction(
        db,
        transactionDraft('ADD', active.id, 100, beforeOpening),
      ),
    ).rejects.toThrow('cannot be dated before');

    await expect(
      createFinancialTransaction(
        db,
        transactionDraft('ADD', active.id, 100, new Date(Date.now() + 60_000)),
      ),
    ).rejects.toThrow('Future-dated');
  });

  it('rejects a backdated deduction that would make a later historical balance negative', async () => {
    const accountId = await createHistoricalAccount('Historical account', 100_000);
    await insertHistoricalTransaction(
      uuidGenerator(),
      'SUBTRACT',
      accountId,
      90_000,
      '2020-02-01T00:00:00.000Z',
      'Food',
    );
    await insertHistoricalTransaction(
      uuidGenerator(),
      'ADD',
      accountId,
      90_000,
      '2020-03-01T00:00:00.000Z',
      'Refund',
    );

    await expect(
      createFinancialTransaction(
        db,
        transactionDraft(
          'SUBTRACT',
          accountId,
          20_000,
          new Date('2020-01-15T00:00:00.000Z'),
        ),
      ),
    ).rejects.toThrow('would make the account balance negative');

    expect((await getAccounts(db))[0].balanceCentavos).toBe(100_000);
    expect(await getRecentTransactions(db)).toHaveLength(2);
  });

  it('rejects a backdated transfer that would overdraw the source historical balance', async () => {
    const sourceId = await createHistoricalAccount('Historical source', 100_000);
    const destinationId = await createHistoricalAccount('Historical destination', 20_000);
    await insertHistoricalTransaction(
      uuidGenerator(),
      'SUBTRACT',
      sourceId,
      90_000,
      '2020-02-01T00:00:00.000Z',
      'Bills',
    );
    await insertHistoricalTransaction(
      uuidGenerator(),
      'ADD',
      sourceId,
      90_000,
      '2020-03-01T00:00:00.000Z',
      'Refund',
    );

    await expect(
      createFinancialTransaction(
        db,
        transactionDraft('TRANSFER', sourceId, 20_000, new Date('2020-01-15T00:00:00.000Z'), {
          relatedAccountId: destinationId,
        }),
      ),
    ).rejects.toThrow('would make the account balance negative');

    expect((await getAccounts(db)).map((account) => account.balanceCentavos)).toEqual([
      20_000,
      100_000,
    ]);
  });

  it('validates categories and notes before writing a ledger record', async () => {
    const account = await createFundedAccount('Metadata account', 1000);
    const date = new Date(account.createdAt);

    expect(
      validateTransactionDraft(
        transactionDraft('ADD', account.id, 100, date, { category: 'Food' }),
      ).category,
    ).toBeDefined();
    expect(
      validateTransactionDraft(
        transactionDraft('TRANSFER', account.id, 100, date, {
          relatedAccountId: 'other-account',
          category: 'Salary',
        }),
      ).category,
    ).toBeDefined();
    expect(
      validateTransactionDraft(
        transactionDraft('ADD', account.id, 100, date, { note: 'x'.repeat(501) }),
      ).note,
    ).toBeDefined();
    expect(await getRecentTransactions(db)).toHaveLength(0);
  });

  it('serializes competing deductions so they cannot spend the same funds twice', async () => {
    const account = await createFundedAccount('Concurrent balance', 30_000);
    const occurredAt = new Date(account.createdAt);
    const attempts = await Promise.allSettled([
      createFinancialTransaction(db, transactionDraft('SUBTRACT', account.id, 20_000, occurredAt)),
      createFinancialTransaction(db, transactionDraft('SUBTRACT', account.id, 20_000, occurredAt)),
    ]);

    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1);
    expect((await getAccounts(db))[0].balanceCentavos).toBe(10_000);
    expect(await getRecentTransactions(db)).toHaveLength(1);
  });

  it('prevents duplicate submissions and rolls back a failed transfer atomically', async () => {
    const source = await createFundedAccount('Atomic source', 50_000);
    const destination = await createFundedAccount('Atomic destination', 10_000);
    const lock = { current: false };
    const transfer = transactionDraft('TRANSFER', source.id, 15_000, new Date(source.createdAt), {
      relatedAccountId: destination.id,
    });
    await Promise.all([
      runSubmissionOnce(lock, () => createFinancialTransaction(db, transfer)),
      runSubmissionOnce(lock, () => createFinancialTransaction(db, transfer)),
    ]);
    expect((await getAccounts(db)).map((account) => account.balanceCentavos)).toEqual([
      25_000,
      35_000,
    ]);
    expect(await getRecentTransactions(db)).toHaveLength(1);

    await raw.execAsync(`
      CREATE TRIGGER reject_test_transfer
      BEFORE INSERT ON transactions
      WHEN NEW.type = 'TRANSFER'
      BEGIN
        SELECT RAISE(ABORT, 'simulated transfer failure');
      END;
    `);
    await expect(
      createFinancialTransaction(
        db,
        transactionDraft('TRANSFER', source.id, 5_000, new Date(source.createdAt), {
          relatedAccountId: destination.id,
        }),
      ),
    ).rejects.toThrow('simulated transfer failure');
    expect((await getAccounts(db)).map((account) => account.balanceCentavos)).toEqual([
      25_000,
      35_000,
    ]);
    expect(await getRecentTransactions(db)).toHaveLength(1);
  });

  it('persists transactions after closing and reopening a SQLite database', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'financialtracker-phase3-'));
    const filename = join(directory, 'financialtracker.db');
    let persistentDatabase = createSQLiteTestDatabase(filename);
    let isOpen = true;
    try {
      await initializeDatabase(persistentDatabase.db);
      const account = await createAccount(
        persistentDatabase.db,
        accountDraft('Persistent wallet', 25_000),
      );
      await createFinancialTransaction(
        persistentDatabase.db,
        transactionDraft('ADD', account.id, 5_000, new Date(account.createdAt), {
          category: 'Gift',
          note: 'Persisted record',
        }),
      );
      persistentDatabase.close();
      isOpen = false;

      persistentDatabase = createSQLiteTestDatabase(filename);
      isOpen = true;
      await initializeDatabase(persistentDatabase.db);
      expect((await getAccounts(persistentDatabase.db))[0].balanceCentavos).toBe(30_000);
      expect(await getRecentTransactions(persistentDatabase.db)).toMatchObject([
        { type: 'ADD', amountCentavos: 5_000, note: 'Persisted record' },
      ]);
    } finally {
      if (isOpen) {
        persistentDatabase.close();
      }
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
