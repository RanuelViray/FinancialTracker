import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { initializeDatabase } from '@/database/migrations';
import { getAccounts } from '@/repositories/account-repository';
import {
  getAccountTransactionHistoryPage,
  getMonthlyFinancialSummary,
  getTransactionById,
  getTransactionHistoryPage,
  getTransactionRevisions,
} from '@/repositories/transaction-repository';
import {
  createFinancialTransaction,
  deleteFinancialTransaction,
  editFinancialTransaction,
} from '@/services/transaction-service';
import { archiveAccount, createAccount } from '@/services/account-service';
import type { AccountDraft, FinancialTransactionDraft } from '@/types/finance';
import { createSQLiteTestDatabase } from '@/test-utils/SQLiteTestDatabase';
import { getCurrentManilaMonth, getManilaMonthRange } from '@/utils/transaction-date';

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(),
}));

const uuidGenerator = jest.mocked(randomUUID);
let nextUuid = 1;
let testDatabase: ReturnType<typeof createSQLiteTestDatabase>;
let db: SQLiteDatabase;
let raw: ReturnType<typeof createSQLiteTestDatabase>['raw'];

function accountDraft(name: string, initialBalanceCentavos: number): AccountDraft {
  return {
    name,
    accountType: 'DIGITAL_BANK',
    classification: 'CURRENT',
    initialBalanceCentavos,
    color: '#14532D',
    icon: null,
  };
}

function transactionDraft(
  type: FinancialTransactionDraft['type'],
  accountId: string,
  amountCentavos: number,
  occurredAt: string,
  extra: Partial<FinancialTransactionDraft> = {},
): FinancialTransactionDraft {
  return { type, accountId, amountCentavos, occurredAt: new Date(occurredAt), ...extra };
}

async function createHistoricalAccount(
  name: string,
  balanceCentavos: number,
  createdAt = '2020-01-01T00:00:00.000Z',
): Promise<string> {
  const accountId = uuidGenerator();
  await raw.runAsync(
    `INSERT INTO accounts (
      id, name, account_type, classification, color, icon, is_archived,
      created_at, updated_at, archived_at
    ) VALUES (?, ?, 'DIGITAL_BANK', 'CURRENT', '#14532D', NULL, 0, ?, ?, NULL)`,
    accountId,
    name,
    createdAt,
    createdAt,
  );
  await raw.runAsync(
    `INSERT INTO transactions (
      id, type, account_id, related_account_id, amount_centavos,
      occurred_at, created_at, note, category
    ) VALUES (?, 'OPENING_BALANCE', ?, NULL, ?, ?, ?, NULL, NULL)`,
    uuidGenerator(),
    accountId,
    balanceCentavos,
    createdAt,
    createdAt,
  );
  return accountId;
}

describe('monthly transaction history and management', () => {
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

  it('calculates the December scenario and refreshes the report after edits and deletions', async () => {
    const gcashId = await createHistoricalAccount('GCash Current', 100_000);
    const mayaId = await createHistoricalAccount('Maya Savings', 200_000);
    const cashId = await createHistoricalAccount('Physical Cash', 50_000);
    const december = getManilaMonthRange(2026, 12);

    await createFinancialTransaction(
      db,
      transactionDraft('ADD', gcashId, 50_000, '2026-12-02T04:00:00.000Z', {
        category: 'Salary',
      }),
    );
    await createFinancialTransaction(
      db,
      transactionDraft('SUBTRACT', cashId, 20_000, '2026-12-03T04:00:00.000Z', {
        category: 'Food',
      }),
    );
    await createFinancialTransaction(
      db,
      transactionDraft('TRANSFER', gcashId, 30_000, '2026-12-04T04:00:00.000Z', {
        relatedAccountId: mayaId,
      }),
    );

    expect(await getMonthlyFinancialSummary(db, december.startInclusive, december.endExclusive))
      .toEqual({
        openingBalanceCentavos: 350_000,
        moneyAddedCentavos: 50_000,
        moneyDeductedCentavos: 20_000,
        initialBalancesIntroducedCentavos: 0,
        internalTransfersCentavos: 30_000,
        netMovementCentavos: 30_000,
        closingBalanceCentavos: 380_000,
      });

    const january = getManilaMonthRange(2027, 1);
    expect(await getMonthlyFinancialSummary(db, january.startInclusive, january.endExclusive))
      .toMatchObject({
        openingBalanceCentavos: 380_000,
        closingBalanceCentavos: 380_000,
      });

    const deduction = (
      await getTransactionHistoryPage(db, {
        ...december,
        type: 'SUBTRACT',
      })
    ).items[0];
    expect(deduction).toMatchObject({ accountId: cashId, amountCentavos: 20_000 });
    const originalCreatedAt = deduction.createdAt;
    await editFinancialTransaction(
      db,
      deduction.id,
      transactionDraft('SUBTRACT', cashId, 10_000, deduction.occurredAt, {
        category: 'Food',
      }),
    );
    expect(await getTransactionById(db, deduction.id)).toMatchObject({
      id: deduction.id,
      createdAt: originalCreatedAt,
      amountCentavos: 10_000,
    });
    expect(await getTransactionRevisions(db, deduction.id)).toHaveLength(1);
    expect(await getMonthlyFinancialSummary(db, december.startInclusive, december.endExclusive))
      .toMatchObject({
        moneyAddedCentavos: 50_000,
        moneyDeductedCentavos: 10_000,
        netMovementCentavos: 40_000,
        closingBalanceCentavos: 390_000,
      });

    await deleteFinancialTransaction(db, deduction.id);
    expect(await getMonthlyFinancialSummary(db, december.startInclusive, december.endExclusive))
      .toMatchObject({
        moneyAddedCentavos: 50_000,
        moneyDeductedCentavos: 0,
        netMovementCentavos: 50_000,
        closingBalanceCentavos: 400_000,
      });

    const transfer = (
      await getTransactionHistoryPage(db, {
        ...december,
        type: 'TRANSFER',
      })
    ).items[0];
    await deleteFinancialTransaction(db, transfer.id);
    const accounts = await getAccounts(db);
    expect(Object.fromEntries(accounts.map(({ name, balanceCentavos }) => [name, balanceCentavos])))
      .toEqual({
        'GCash Current': 150_000,
        'Maya Savings': 200_000,
        'Physical Cash': 50_000,
      });
    expect(await getMonthlyFinancialSummary(db, december.startInclusive, december.endExclusive))
      .toMatchObject({
        internalTransfersCentavos: 0,
        closingBalanceCentavos: 400_000,
      });
  });

  it('keeps new account opening balances separate from income', async () => {
    const created = await createAccount(db, accountDraft('December account', 100_000));
    const month = getCurrentManilaMonth();
    const range = getManilaMonthRange(month.year, month.month);
    const summary = await getMonthlyFinancialSummary(db, range.startInclusive, range.endExclusive);
    const opening = (
      await getTransactionHistoryPage(db, {
        ...range,
        type: 'OPENING_BALANCE',
        accountId: created.id,
      })
    ).items;

    expect(summary).toMatchObject({
      moneyAddedCentavos: 0,
      moneyDeductedCentavos: 0,
      initialBalancesIntroducedCentavos: 100_000,
      closingBalanceCentavos: 100_000,
    });
    expect(opening).toHaveLength(1);
    expect(opening[0].type).toBe('OPENING_BALANCE');
  });

  it('reports an inactive month with no activity and includes transactions at exact boundaries correctly', async () => {
    const accountId = await createHistoricalAccount(
      'Boundary account',
      10_000,
      '2019-12-01T00:00:00.000Z',
    );
    const january = getManilaMonthRange(2020, 1);
    const beforeStart = new Date(new Date(january.startInclusive).getTime() - 1).toISOString();
    const beforeEnd = new Date(new Date(january.endExclusive).getTime() - 1).toISOString();
    await createFinancialTransaction(
      db,
      transactionDraft('ADD', accountId, 100, beforeStart),
    );
    await createFinancialTransaction(
      db,
      transactionDraft('ADD', accountId, 200, january.startInclusive),
    );
    await createFinancialTransaction(
      db,
      transactionDraft('SUBTRACT', accountId, 50, beforeEnd),
    );
    await createFinancialTransaction(
      db,
      transactionDraft('ADD', accountId, 700, january.endExclusive),
    );

    expect(await getMonthlyFinancialSummary(db, january.startInclusive, january.endExclusive))
      .toMatchObject({
        openingBalanceCentavos: 10_100,
        moneyAddedCentavos: 200,
        moneyDeductedCentavos: 50,
        closingBalanceCentavos: 10_250,
      });

    const february = getManilaMonthRange(2020, 2);
    expect(await getMonthlyFinancialSummary(db, february.startInclusive, february.endExclusive))
      .toMatchObject({
        openingBalanceCentavos: 10_250,
        moneyAddedCentavos: 700,
        moneyDeductedCentavos: 0,
        closingBalanceCentavos: 10_950,
      });

    const march = getManilaMonthRange(2020, 3);
    expect(await getMonthlyFinancialSummary(db, march.startInclusive, march.endExclusive))
      .toMatchObject({
        openingBalanceCentavos: 10_950,
        moneyAddedCentavos: 0,
        moneyDeductedCentavos: 0,
        closingBalanceCentavos: 10_950,
      });
  });

  it('supports case-insensitive search, escaped wildcards, combined filters, and archived accounts', async () => {
    const sourceId = await createHistoricalAccount('GCash Main', 100_000);
    const destinationId = await createHistoricalAccount('Old Maya', 50_000);
    const month = getManilaMonthRange(2026, 12);
    await createFinancialTransaction(
      db,
      transactionDraft('ADD', sourceId, 500, '2026-12-02T04:00:00.000Z', {
        category: 'Salary',
        note: 'Rent 100%_paid',
      }),
    );
    await createFinancialTransaction(
      db,
      transactionDraft('TRANSFER', sourceId, 1_000, '2026-12-03T04:00:00.000Z', {
        relatedAccountId: destinationId,
      }),
    );

    const caseInsensitive = await getTransactionHistoryPage(db, {
      ...month,
      search: 'gCaSh mAiN',
    });
    expect(caseInsensitive.items.map(({ type }) => type)).toEqual(['TRANSFER', 'ADD']);

    const wildcardSearch = await getTransactionHistoryPage(db, {
      ...month,
      type: 'ADD',
      search: '100%_paid',
    });
    expect(wildcardSearch.items).toHaveLength(1);
    expect(wildcardSearch.items[0].note).toBe('Rent 100%_paid');

    const combined = await getTransactionHistoryPage(db, {
      ...month,
      type: 'ADD',
      accountId: sourceId,
      category: 'Salary',
    });
    expect(combined.items).toHaveLength(1);
    expect(combined.items[0].id).toBe(wildcardSearch.items[0].id);

    const incoming = await getAccountTransactionHistoryPage(db, destinationId);
    expect(incoming.items.filter(({ type }) => type === 'TRANSFER')).toHaveLength(1);
    expect(incoming.items[0]).toMatchObject({
      accountId: sourceId,
      relatedAccountId: destinationId,
      relatedAccountName: 'Old Maya',
    });

    const archivedId = await createHistoricalAccount('Archived history', 50_000);
    await createFinancialTransaction(
      db,
      transactionDraft('ADD', archivedId, 500, '2026-12-02T04:00:00.000Z'),
    );
    await createFinancialTransaction(
      db,
      transactionDraft('SUBTRACT', archivedId, 50_500, '2026-12-03T04:00:00.000Z'),
    );
    await archiveAccount(db, archivedId);
    const archivedHistory = await getAccountTransactionHistoryPage(db, archivedId);
    expect(archivedHistory.items.map(({ type }) => type)).toEqual([
      'SUBTRACT',
      'ADD',
      'OPENING_BALANCE',
    ]);
  });

  it('edits transfers atomically without changing their id, type, or creation timestamp', async () => {
    const sourceId = await createHistoricalAccount('Transfer source', 100_000);
    const oldDestinationId = await createHistoricalAccount('Old destination', 50_000);
    const newDestinationId = await createHistoricalAccount('New destination', 25_000);
    const transferDate = '2026-12-02T04:00:00.000Z';
    await createFinancialTransaction(
      db,
      transactionDraft('TRANSFER', sourceId, 30_000, transferDate, {
        relatedAccountId: oldDestinationId,
      }),
    );
    const month = getManilaMonthRange(2026, 12);
    const original = (
      await getTransactionHistoryPage(db, { ...month, type: 'TRANSFER' })
    ).items[0];

    await editFinancialTransaction(
      db,
      original.id,
      transactionDraft('TRANSFER', sourceId, 20_000, transferDate, {
        relatedAccountId: newDestinationId,
      }),
    );
    const updated = await getTransactionById(db, original.id);
    expect(updated).toMatchObject({
      id: original.id,
      type: 'TRANSFER',
      accountId: sourceId,
      relatedAccountId: newDestinationId,
      amountCentavos: 20_000,
      createdAt: original.createdAt,
    });
    expect(await getTransactionRevisions(db, original.id)).toHaveLength(1);
    expect(
      Object.fromEntries(
        (await getAccounts(db)).map(({ name, balanceCentavos }) => [name, balanceCentavos]),
      ),
    ).toEqual({
      'New destination': 45_000,
      'Old destination': 50_000,
      'Transfer source': 80_000,
    });

    await expect(
      editFinancialTransaction(
        db,
        original.id,
        transactionDraft('ADD', sourceId, 20_000, transferDate),
      ),
    ).rejects.toThrow('type cannot be changed');
    expect((await getTransactionById(db, original.id))?.type).toBe('TRANSFER');
    expect(await getTransactionHistoryPage(db, { ...month, type: 'TRANSFER' })).toMatchObject({
      items: [{ id: original.id }],
      hasMore: false,
    });
  });

  it('rejects edits and deletions that would invalidate historical balances atomically', async () => {
    const accountId = await createHistoricalAccount('Historical balance', 100_000);
    await createFinancialTransaction(
      db,
      transactionDraft('ADD', accountId, 50_000, '2026-12-02T04:00:00.000Z'),
    );
    await createFinancialTransaction(
      db,
      transactionDraft('SUBTRACT', accountId, 150_000, '2026-12-03T04:00:00.000Z'),
    );

    const addition = (
      await getTransactionHistoryPage(db, {
        ...getManilaMonthRange(2026, 12),
        type: 'ADD',
      })
    ).items[0];
    await expect(
      editFinancialTransaction(
        db,
        addition.id,
        transactionDraft('ADD', accountId, 49_999, '2026-12-02T04:00:00.000Z'),
      ),
    ).rejects.toThrow('would make the account balance negative');
    await expect(
      deleteFinancialTransaction(db, addition.id),
    ).rejects.toThrow('would make the account balance negative');

    expect((await getAccounts(db))[0].balanceCentavos).toBe(0);
    expect(await getTransactionRevisions(db, addition.id)).toHaveLength(0);
  });

  it('protects opening entries and requires archived accounts to be restored before edits', async () => {
    const account = await createAccount(db, accountDraft('Protected account', 0));
    const range = getManilaMonthRange(
      getCurrentManilaMonth().year,
      getCurrentManilaMonth().month,
    );
    const opening = (
      await getTransactionHistoryPage(db, {
        ...range,
        type: 'OPENING_BALANCE',
        accountId: account.id,
      })
    ).items[0];
    await expect(
      editFinancialTransaction(
        db,
        opening.id,
        transactionDraft('ADD', account.id, 100, account.createdAt),
      ),
    ).rejects.toThrow('Opening balance entries cannot be edited');
    await expect(deleteFinancialTransaction(db, opening.id)).rejects.toThrow(
      'Opening balance entries cannot be deleted',
    );

    const funded = await createHistoricalAccount('Zero archived account', 10_000);
    await createFinancialTransaction(
      db,
      transactionDraft('SUBTRACT', funded, 10_000, '2026-12-02T04:00:00.000Z'),
    );
    await raw.runAsync(
      `UPDATE accounts SET is_archived = 1, archived_at = ?, updated_at = ? WHERE id = ?`,
      '2026-12-05T00:00:00.000Z',
      '2026-12-05T00:00:00.000Z',
      funded,
    );
    const history = await getAccountTransactionHistoryPage(db, funded);
    await expect(
      editFinancialTransaction(
        db,
        history.items[0].id,
        transactionDraft('SUBTRACT', funded, 9_000, '2026-12-02T04:00:00.000Z'),
      ),
    ).rejects.toThrow('Archived accounts');
  });

  it('rolls back a transaction update when its revision cannot be recorded', async () => {
    const accountId = await createHistoricalAccount('Revision rollback', 10_000);
    await createFinancialTransaction(
      db,
      transactionDraft('ADD', accountId, 1_000, '2026-12-02T04:00:00.000Z'),
    );
    const transaction = (
      await getTransactionHistoryPage(db, {
        ...getManilaMonthRange(2026, 12),
        type: 'ADD',
      })
    ).items[0];
    await raw.execAsync(`
      CREATE TRIGGER reject_test_revision
      BEFORE INSERT ON transaction_revisions
      BEGIN
        SELECT RAISE(ABORT, 'simulated revision failure');
      END;
    `);

    await expect(
      editFinancialTransaction(
        db,
        transaction.id,
        transactionDraft('ADD', accountId, 2_000, transaction.occurredAt),
      ),
    ).rejects.toThrow('simulated revision failure');
    expect(await getTransactionById(db, transaction.id)).toMatchObject({
      amountCentavos: 1_000,
      updatedAt: null,
      voidedAt: null,
    });
    expect(await getTransactionRevisions(db, transaction.id)).toHaveLength(0);
    expect((await getAccounts(db))[0].balanceCentavos).toBe(11_000);
  });

  it('rolls back a deletion when its revision fails and rejects repeated deletion', async () => {
    const accountId = await createHistoricalAccount('Delete rollback', 10_000);
    await createFinancialTransaction(
      db,
      transactionDraft('ADD', accountId, 1_000, '2026-12-02T04:00:00.000Z'),
    );
    const transaction = (
      await getTransactionHistoryPage(db, {
        ...getManilaMonthRange(2026, 12),
        type: 'ADD',
      })
    ).items[0];
    await raw.execAsync(`
      CREATE TRIGGER reject_test_revision
      BEFORE INSERT ON transaction_revisions
      BEGIN
        SELECT RAISE(ABORT, 'simulated revision failure');
      END;
    `);

    await expect(deleteFinancialTransaction(db, transaction.id)).rejects.toThrow(
      'simulated revision failure',
    );
    expect(await getTransactionById(db, transaction.id)).toMatchObject({
      amountCentavos: 1_000,
      updatedAt: null,
      voidedAt: null,
    });
    expect(await getTransactionRevisions(db, transaction.id)).toHaveLength(0);
    expect((await getAccounts(db))[0].balanceCentavos).toBe(11_000);

    await raw.execAsync('DROP TRIGGER reject_test_revision');
    await deleteFinancialTransaction(db, transaction.id);
    expect(await getTransactionById(db, transaction.id)).toMatchObject({
      voidedAt: expect.any(String),
    });
    await expect(deleteFinancialTransaction(db, transaction.id)).rejects.toThrow(
      'This transaction has already been deleted.',
    );
    expect(await getTransactionRevisions(db, transaction.id)).toMatchObject([
      { modificationType: 'DELETE' },
    ]);
  });

  it('returns bounded pages for a synthetic history containing thousands of rows', async () => {
    const accountId = await createHistoricalAccount('Large history', 100_000);
    const now = Date.now();
    const occurredAt = new Date(now - 3_000).toISOString();
    await db.withTransactionAsync(async () => {
      for (let index = 0; index < 2_500; index += 1) {
        const createdAt = new Date(now - 2_500 + index).toISOString();
        await db.runAsync(
          `INSERT INTO transactions (
            id, type, account_id, related_account_id, amount_centavos,
            occurred_at, created_at, note, category
          ) VALUES (?, 'ADD', ?, NULL, 1, ?, ?, NULL, NULL)`,
          `synthetic-${index.toString().padStart(4, '0')}`,
          accountId,
          occurredAt,
          createdAt,
        );
      }
    });

    const month = getCurrentManilaMonth();
    const page = await getTransactionHistoryPage(db, {
      ...getManilaMonthRange(month.year, month.month),
      limit: 50,
    });
    expect(page.items).toHaveLength(50);
    expect(page.hasMore).toBe(true);
    expect(page.items.every((record) => record.type === 'ADD')).toBe(true);
  });
});
