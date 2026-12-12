import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { createSQLiteTestDatabase } from '@/test-utils/SQLiteTestDatabase';
import { initializeDatabase } from '@/database/migrations';
import { getAccount, getAccounts } from '@/repositories/account-repository';
import { getMonthlyFinancialSummary } from '@/repositories/transaction-repository';
import {
  archiveAccount,
  createAccount,
  deleteAccount,
  editAccount,
  getAccountDeletionReview,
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
  classification: 'PHYSICAL_CASH',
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

  it('rejects incompatible classifications in domain validation and persistence', async () => {
    expect(validateAccountDraft({ ...validDraft, classification: 'SAVINGS' }).classification)
      .toBe('Physical Cash accounts are classified as Physical Cash.');
    await expect(createAccount(db, { ...validDraft, classification: 'CURRENT' }))
      .rejects.toThrow('Physical Cash accounts are classified as Physical Cash.');
  });

  it('limits new Current and Savings classifications to Bank and E-Wallet accounts', async () => {
    const unsupportedDraft: AccountDraft = {
      ...validDraft,
      accountType: 'OTHER',
      classification: 'CURRENT',
      initialBalanceCentavos: 0,
    };
    expect(validateAccountDraft(unsupportedDraft).accountType).toBe(
      'Choose a supported Bank, E-Wallet, or Physical Cash account type.',
    );
    await expect(createAccount(db, unsupportedDraft)).rejects.toThrow(
      'Choose a supported Bank, E-Wallet, or Physical Cash account type.',
    );
  });

  it('preserves editable legacy Other accounts without allowing new Other account types', async () => {
    await insertAccountWithoutHistory('legacy-other', 'OTHER');
    await editAccount(db, 'legacy-other', {
      ...validDraft,
      name: 'Legacy Other account',
      accountType: 'OTHER',
      classification: 'CURRENT',
    });
    expect(await getAccount(db, 'legacy-other')).toMatchObject({
      name: 'Legacy Other account',
      accountType: 'OTHER',
      classification: 'CURRENT',
    });

    const bank = await createAccount(db, {
      ...validDraft,
      name: 'Bank account',
      accountType: 'TRADITIONAL_BANK',
      classification: 'CURRENT',
    });
    await expect(editAccount(db, bank.id, {
      ...validDraft,
      accountType: 'OTHER',
      classification: 'CURRENT',
    })).rejects.toThrow('New accounts must use a supported Bank, E-Wallet, or Physical Cash type.');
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
      accountType: 'DIGITAL_BANK',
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

  async function insertAccountWithoutHistory(
    id: string,
    accountType:
      | 'TRADITIONAL_BANK'
      | 'DIGITAL_BANK'
      | 'E_WALLET'
      | 'PHYSICAL_CASH'
      | 'OTHER' = 'TRADITIONAL_BANK',
    archivedAt: string | null = null,
  ) {
    const timestamp = '2026-12-12T00:00:00.000Z';
    await raw.runAsync(
      `INSERT INTO accounts (
        id, name, account_type, classification, color, icon, is_archived,
        created_at, updated_at, archived_at
      ) VALUES (?, ?, ?, ?, '#14532D', NULL, ?, ?, ?, ?)`,
      id,
      id,
      accountType,
      accountType === 'PHYSICAL_CASH' ? 'CURRENT' : 'CURRENT',
      archivedAt === null ? 0 : 1,
      timestamp,
      timestamp,
      archivedAt,
    );
  }

  it.each([
    ['bank', 'TRADITIONAL_BANK'],
    ['e-wallet', 'E_WALLET'],
    ['Physical Cash', 'PHYSICAL_CASH'],
  ] as const)('soft deletes funded %s accounts without removing their ledger', async (_label, type) => {
    await insertAccountWithoutHistory('empty-account', type);
    await raw.runAsync(
      `INSERT INTO transactions (
        id, type, account_id, related_account_id, amount_centavos, occurred_at, created_at, note
      ) VALUES ('opening-funded', 'OPENING_BALANCE', 'empty-account', NULL, 2500,
        '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z', NULL)`,
    );

    await deleteAccount(db, 'empty-account', 'DELETE', { pinEnabled: false });

    expect(await getAccount(db, 'empty-account')).toMatchObject({ isDeleted: true, balanceCentavos: 2500 });
    expect((await getAccounts(db, true)).some(({ id }) => id === 'empty-account')).toBe(false);
    expect(calculateFinancialSummary(await getAccounts(db, true)).overallCentavos).toBe(0);
    expect(await raw.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) AS count FROM transactions WHERE account_id = 'empty-account'`,
    )).toEqual({ count: 1 });
  });

  it('deletes an eligible archived account', async () => {
    await insertAccountWithoutHistory('archived-empty', 'TRADITIONAL_BANK', '2026-12-12T00:00:00.000Z');
    expect((await getAccountDeletionReview(db, 'archived-empty'))?.account.isArchived).toBe(true);

    await deleteAccount(db, 'archived-empty', 'DELETE', { pinEnabled: false });

    expect((await getAccount(db, 'archived-empty'))?.isDeleted).toBe(true);
  });

  it.each(['delete', 'DELET', 'DELETE ', ' DELETE'])('rejects invalid typed confirmation: %j', async (confirmation) => {
    await insertAccountWithoutHistory('confirmation-account');

    await expect(deleteAccount(db, 'confirmation-account', confirmation, { pinEnabled: false })).rejects.toThrow(
      'Type DELETE to confirm.',
    );
    expect((await getAccount(db, 'confirmation-account'))?.isDeleted).toBe(false);
  });

  it('keeps monthly transfer reporting unchanged after soft deletion', async () => {
    await insertAccountWithoutHistory('monthly-source');
    await insertAccountWithoutHistory('monthly-destination', 'E_WALLET');
    const date = '2026-12-12T00:00:00.000Z';
    await raw.runAsync(
      `INSERT INTO transactions (
        id, type, account_id, related_account_id, amount_centavos,
        occurred_at, created_at, note, category, updated_at, voided_at
      ) VALUES ('monthly-transfer', 'TRANSFER', 'monthly-source', 'monthly-destination',
        100, ?, ?, NULL, NULL, NULL, NULL)`, date, date,
    );
    await raw.runAsync(
      `INSERT INTO transaction_revisions (
        id, transaction_id, modification_type, previous_values, new_values, changed_at
      ) VALUES ('monthly-revision', 'monthly-transfer', 'EDIT', '{}', '{}', ?)`, date,
    );
    const range = ['2026-12-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'] as const;
    const before = await getMonthlyFinancialSummary(db, ...range);
    expect(before.internalTransfersCentavos).toBe(100);

    await deleteAccount(db, 'monthly-source', 'DELETE', { pinEnabled: false });
    await deleteAccount(db, 'monthly-destination', 'DELETE', { pinEnabled: false });

    expect(await getMonthlyFinancialSummary(db, ...range)).toEqual(before);
    expect(await raw.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) AS count FROM transaction_revisions WHERE id = 'monthly-revision'`,
    )).toEqual({ count: 1 });
  });

  it('preserves both sides of historical and voided transfers', async () => {
    await insertAccountWithoutHistory('transfer-source');
    await insertAccountWithoutHistory('transfer-destination', 'E_WALLET');
    await raw.runAsync(
      `INSERT INTO transactions (
        id, type, account_id, related_account_id, amount_centavos,
        occurred_at, created_at, note, category, updated_at, voided_at
      ) VALUES ('voided-transfer', 'TRANSFER', 'transfer-source', 'transfer-destination',
        100, '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z', NULL, NULL, NULL,
        '2026-12-12T00:00:00.000Z')`,
    );

    const destinationReview = await getAccountDeletionReview(db, 'transfer-destination');
    expect(destinationReview).toMatchObject({ transactionCount: 1 });
    await deleteAccount(db, 'transfer-source', 'DELETE', { pinEnabled: false });
    await deleteAccount(db, 'transfer-destination', 'DELETE', { pinEnabled: false });
    expect(await raw.getFirstAsync<{ account_id: string; related_account_id: string }>(
      `SELECT account_id, related_account_id FROM transactions WHERE id = 'voided-transfer'`,
    )).toEqual({ account_id: 'transfer-source', related_account_id: 'transfer-destination' });
  });

  it('prevents duplicate deletion and rolls back failed soft deletes', async () => {
    await insertAccountWithoutHistory('duplicate-account');
    await deleteAccount(db, 'duplicate-account', 'DELETE', { pinEnabled: false });
    await expect(deleteAccount(db, 'duplicate-account', 'DELETE', { pinEnabled: false })).rejects.toThrow(
      'This account no longer exists.',
    );
    expect((await getAccount(db, 'duplicate-account'))?.isDeleted).toBe(true);

    await insertAccountWithoutHistory('rollback-account');
    await raw.execAsync(`
      CREATE TRIGGER test_account_delete_rollback
      BEFORE UPDATE OF deleted_at ON accounts WHEN OLD.id = 'rollback-account'
      BEGIN SELECT RAISE(ABORT, 'test rollback'); END;
    `);
    await expect(deleteAccount(db, 'rollback-account', 'DELETE', { pinEnabled: false })).rejects.toThrow(
      'test rollback',
    );
    expect(await getAccount(db, 'rollback-account')).not.toBeNull();
  });

  it('requires successful PIN verification when PIN protection is enabled', async () => {
    await insertAccountWithoutHistory('pin-protected-account');
    const verifyPin = jest.fn(async (pin: string) => ({
      success: pin === '123456',
      retryAt: null,
    }));

    await expect(deleteAccount(db, 'pin-protected-account', 'DELETE', { pinEnabled: true }))
      .rejects.toThrow('Verify the current app PIN before deleting this account.');
    await expect(deleteAccount(db, 'pin-protected-account', 'DELETE', {
      pinEnabled: true,
      pin: '000000',
      verifyPin,
    })).rejects.toThrow('The current app PIN is incorrect.');
    expect(await getAccount(db, 'pin-protected-account')).not.toBeNull();

    await expect(deleteAccount(db, 'pin-protected-account', 'DELETE', {
      pinEnabled: true,
      pin: '123456',
      verifyPin,
      authorizationIsCurrent: () => false,
    })).rejects.toThrow('Account deletion was cancelled. No records were changed.');
    expect(await getAccount(db, 'pin-protected-account')).not.toBeNull();

    await deleteAccount(db, 'pin-protected-account', 'DELETE', {
      pinEnabled: true,
      pin: '123456',
      verifyPin,
    });
    expect((await getAccount(db, 'pin-protected-account'))?.isDeleted).toBe(true);
    expect(verifyPin).toHaveBeenCalledTimes(3);
  });

  it('does not delete if a pending deletion authorization was cancelled', async () => {
    await insertAccountWithoutHistory('cancelled-account');

    await expect(deleteAccount(db, 'cancelled-account', 'DELETE', {
      pinEnabled: false,
      authorizationIsCurrent: () => false,
    })).rejects.toThrow('Account deletion was cancelled. No records were changed.');
    expect((await getAccount(db, 'cancelled-account'))?.isDeleted).toBe(false);
  });

  it('keeps the schema version and existing accounts when initialization repeats', async () => {
    const before = (await getAccounts(db)).map((account) => account.id);
    await initializeDatabase(db);

    expect(await raw.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({
      user_version: 6,
    });
    expect((await getAccounts(db)).map((account) => account.id)).toEqual(before);
  });
});
