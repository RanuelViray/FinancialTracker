import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { createSQLiteTestDatabase } from '@/test-utils/SQLiteTestDatabase';
import { initializeDatabase } from '@/database/migrations';
import { getAccount, getAccounts } from '@/repositories/account-repository';
import {
  archiveAccount,
  createAccount,
  editAccount,
  restoreAccount,
  validateAccountDraft,
} from '@/services/account-service';
import { calculateFinancialSummary } from '@/services/financial-calculations';
import type { AccountDraft } from '@/types/finance';

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(),
}));

const uuidGenerator = jest.mocked(randomUUID);
let nextUuid = 1;
let testDatabase: ReturnType<typeof createSQLiteTestDatabase>;
let db: SQLiteDatabase;
let raw: ReturnType<typeof createSQLiteTestDatabase>['raw'];

const validDraft: AccountDraft = {
  name: 'Cash wallet',
  accountType: 'PHYSICAL_CASH',
  classification: 'CURRENT',
  initialBalanceCentavos: 0,
  color: '#14532D',
  icon: 'cash',
};

describe('local account persistence', () => {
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

  it('creates a zero-balance account and its opening ledger entry atomically', async () => {
    const account = await createAccount(db, validDraft);
    const ledger = await raw.getFirstAsync<{
      type: string;
      amount_centavos: number;
      account_id: string;
    }>('SELECT type, amount_centavos, account_id FROM transactions WHERE account_id = ?', account.id);

    expect(account.balanceCentavos).toBe(0);
    expect(ledger).toEqual({
      type: 'OPENING_BALANCE',
      amount_centavos: 0,
      account_id: account.id,
    });
  });

  it('stores the initial balance only as integer centavos', async () => {
    const account = await createAccount(db, {
      ...validDraft,
      name: 'Savings account',
      accountType: 'DIGITAL_BANK',
      classification: 'SAVINGS',
      initialBalanceCentavos: 125050,
    });

    expect(account.balanceCentavos).toBe(125050);
    expect((await getAccount(db, account.id))?.balanceCentavos).toBe(125050);
  });

  it('rejects invalid names and unsafe or negative initial balances', () => {
    expect(
      validateAccountDraft({ ...validDraft, name: '   ' }).name,
    ).toBe('Enter an account name.');
    expect(
      validateAccountDraft({ ...validDraft, initialBalanceCentavos: -1 }).initialBalance,
    ).toBe('Enter a non-negative amount with up to two decimal places.');
    expect(
      validateAccountDraft({
        ...validDraft,
        initialBalanceCentavos: Number.MAX_SAFE_INTEGER + 1,
      }).initialBalance,
    ).toBe('Enter a non-negative amount with up to two decimal places.');
  });

  it('rolls back account creation if the opening ledger insert fails', async () => {
    const ids = [
      '00000000-0000-4000-8000-000000000101',
      '00000000-0000-4000-8000-000000000102',
      '00000000-0000-4000-8000-000000000103',
      '00000000-0000-4000-8000-000000000102',
    ];
    uuidGenerator.mockImplementation(() => ids.shift() ?? 'invalid-id');
    const before = (await getAccounts(db)).length;

    await createAccount(db, validDraft);
    await expect(createAccount(db, { ...validDraft, name: 'Will roll back' })).rejects.toThrow();

    expect((await getAccounts(db)).length).toBe(before + 1);
    expect(
      await raw.getFirstAsync<{ name: string }>(
        'SELECT name FROM accounts WHERE name = ?',
        'Will roll back',
      ),
    ).toBeNull();
  });

  it('recomputes classifications without changing the ledger balance', async () => {
    const account = await createAccount(db, {
      ...validDraft,
      initialBalanceCentavos: 48025,
    });
    await editAccount(db, account.id, {
      ...validDraft,
      classification: 'SAVINGS',
    });

    const updated = await getAccount(db, account.id);
    const summary = calculateFinancialSummary(await getAccounts(db));

    expect(updated?.balanceCentavos).toBe(48025);
    expect(summary.currentCentavos).toBe(0);
    expect(summary.savingsCentavos).toBe(48025);
  });

  it('blocks archiving non-zero accounts and supports restoring zero-balance accounts', async () => {
    const funded = await createAccount(db, {
      ...validDraft,
      initialBalanceCentavos: 500,
    });
    await expect(archiveAccount(db, funded.id)).rejects.toThrow(
      'An account must have a zero balance before it can be archived.',
    );

    const empty = await createAccount(db, { ...validDraft, name: 'Empty cash' });
    await archiveAccount(db, empty.id);
    expect((await getAccounts(db)).some((account) => account.id === empty.id)).toBe(false);
    expect((await getAccounts(db, true)).find((account) => account.id === empty.id)?.isArchived).toBe(
      true,
    );

    await restoreAccount(db, empty.id);
    expect((await getAccount(db, empty.id))?.isArchived).toBe(false);
  });

  it('keeps the schema version and existing accounts when initialization repeats', async () => {
    const before = (await getAccounts(db)).map((account) => account.id);
    await initializeDatabase(db);

    expect(await raw.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({
      user_version: 4,
    });
    expect((await getAccounts(db)).map((account) => account.id)).toEqual(before);
  });
});
