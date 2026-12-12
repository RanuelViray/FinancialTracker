/* eslint-disable @typescript-eslint/no-require-imports -- Install test doubles before importing services. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSQLiteTestDatabase } from '@/test-utils/SQLiteTestDatabase';
import { initializeDatabase } from '@/database/migrations';
import type { SQLiteDatabase } from 'expo-sqlite';

jest.doMock('expo-crypto', () => {
  const crypto = require('node:crypto') as typeof import('node:crypto');

  class TestEncryptionKey {
    constructor(readonly bytes: Uint8Array) {}

    static async import(bytes: Uint8Array) {
      return new TestEncryptionKey(bytes);
    }
  }

  class TestSealedData {
    constructor(readonly bytes: Uint8Array) {}

    static fromCombined(value: string) {
      return new TestSealedData(Uint8Array.from(Buffer.from(value, 'base64')));
    }

    async combined() {
      return Buffer.from(this.bytes).toString('base64');
    }
  }

  return {
    AESEncryptionKey: TestEncryptionKey,
    AESSealedData: TestSealedData,
    getRandomBytesAsync: async (length: number) =>
      Uint8Array.from(crypto.randomBytes(length)),
    aesEncryptAsync: async (
      plaintext: Uint8Array,
      key: TestEncryptionKey,
      options: { additionalData: Uint8Array },
    ) => {
      const nonce = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key.bytes, nonce);
      cipher.setAAD(options.additionalData);
      const ciphertext = Buffer.concat([
        cipher.update(plaintext),
        cipher.final(),
      ]);
      return new TestSealedData(
        Uint8Array.from(Buffer.concat([nonce, ciphertext, cipher.getAuthTag()])),
      );
    },
    aesDecryptAsync: async (
      sealed: TestSealedData,
      key: TestEncryptionKey,
      options: { additionalData: Uint8Array },
    ) => {
      const bytes = Buffer.from(sealed.bytes);
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key.bytes,
        bytes.subarray(0, 12),
      );
      decipher.setAAD(options.additionalData);
      decipher.setAuthTag(bytes.subarray(bytes.length - 16));
      return Uint8Array.from(
        Buffer.concat([
          decipher.update(bytes.subarray(12, bytes.length - 16)),
          decipher.final(),
        ]),
      );
    },
  };
});

jest.doMock('@noble/hashes/pbkdf2.js', () => {
  const crypto = require('node:crypto') as typeof import('node:crypto');
  return {
    pbkdf2Async: (
      _hash: unknown,
      password: Uint8Array,
      salt: Uint8Array,
      options: { c: number; dkLen: number },
    ) =>
      new Promise<Uint8Array>((resolve, reject) => {
        crypto.pbkdf2(
          password,
          salt,
          options.c,
          options.dkLen,
          'sha256',
          (error, derivedKey) => {
            if (error) {
              reject(error);
            } else {
              resolve(Uint8Array.from(derivedKey));
            }
          },
        );
      }),
  };
});

const {
  createEncryptedFinancialBackup,
  inspectEncryptedFinancialBackup,
  restoreFinancialData,
} = require('@/services/financial-backup') as typeof import('@/services/financial-backup');
const {
  resetFinancialData,
  verifyFinancialDataIntegrity,
} = require('@/services/financial-data-maintenance') as typeof import('@/services/financial-data-maintenance');
const { getAccounts } =
  require('@/repositories/account-repository') as typeof import('@/repositories/account-repository');
const { getMonthlyFinancialSummary } =
  require('@/repositories/transaction-repository') as typeof import('@/repositories/transaction-repository');
const { createFinancialCsv } =
  require('@/services/financial-csv') as typeof import('@/services/financial-csv');
const { readFinancialDataSnapshot } =
  require('@/services/financial-data') as typeof import('@/services/financial-data');
const { calculateFinancialSummary } =
  require('@/services/financial-calculations') as typeof import('@/services/financial-calculations');

const PASSWORD = 'a sufficiently long backup passphrase';
const ACCOUNT_CREATED = '2024-01-01T00:00:00.000Z';
const LEGACY_BACKUP_FIXTURE = readFileSync(
  join(__dirname, 'fixtures', 'financialtracker-encrypted-backup-v1.ftbackup'),
  'utf8',
);

async function createDatabase() {
  const testDatabase = createSQLiteTestDatabase();
  await initializeDatabase(testDatabase.db);
  return testDatabase;
}

async function insertAccount(
  db: SQLiteDatabase,
  id: string,
  name = 'Everyday account',
  amount = 1000,
) {
  await db.runAsync(
    `INSERT INTO accounts (
      id, name, account_type, classification, color, icon, is_archived,
      created_at, updated_at, archived_at
    ) VALUES (?, ?, 'PHYSICAL_CASH', 'CURRENT', '#14532D', 'cash', 0, ?, ?, NULL)`,
    id,
    name,
    ACCOUNT_CREATED,
    ACCOUNT_CREATED,
  );
  await db.runAsync(
    `INSERT INTO transactions (
      id, type, account_id, related_account_id, amount_centavos,
      occurred_at, created_at, note, category, updated_at, voided_at
    ) VALUES (?, 'OPENING_BALANCE', ?, NULL, ?, ?, ?, NULL, NULL, NULL, NULL)`,
    `opening-${id}`,
    id,
    amount,
    ACCOUNT_CREATED,
    ACCOUNT_CREATED,
  );
}

describe('financial data portability', () => {
  it('restores a legacy FinancialTracker v1 encrypted backup fixture', async () => {
    const database = await createDatabase();
    try {
      const validated = await inspectEncryptedFinancialBackup(LEGACY_BACKUP_FIXTURE, PASSWORD);
      expect(validated.preview).toMatchObject({ accounts: 1, transactions: 1, balanceCentavos: 1000 });

      await restoreFinancialData(database.db, validated);
      const restored = await readFinancialDataSnapshot(database.db);
      expect(restored.accounts).toMatchObject([
        {
          id: 'cash',
          name: 'Everyday account',
          account_type: 'PHYSICAL_CASH',
          classification: 'CURRENT',
        },
      ]);
      expect(restored.transactions).toMatchObject([
        { id: 'opening-cash', type: 'OPENING_BALANCE', amount_centavos: 1000 },
      ]);
    } finally {
      database.close();
    }
  });

  it('encrypts and validates backups, rejecting wrong passphrases and tampering', async () => {
    const database = await createDatabase();
    try {
      await insertAccount(database.db, 'cash');
      const serialized = await createEncryptedFinancialBackup(
        database.db,
        PASSWORD,
        '2024-02-01T12:00:00.000Z',
      );

      const inspected = await inspectEncryptedFinancialBackup(serialized, PASSWORD);
      const envelope = JSON.parse(serialized) as Record<string, unknown>;
      expect(envelope).toMatchObject({
        format: 'financialtracker-encrypted-backup',
        formatVersion: 1,
        kdf: 'PBKDF2-HMAC-SHA256',
        iterations: 600_000,
        cipher: 'AES-256-GCM',
      });
      expect(inspected.preview).toEqual({
        accounts: 1,
        transactions: 1,
        voidedTransactions: 0,
        revisions: 0,
        balanceCentavos: 1000,
      });
      await expect(
        inspectEncryptedFinancialBackup(serialized, 'a different backup passphrase'),
      ).rejects.toThrow('Check the passphrase and file integrity');

      const tamperedEnvelope = JSON.parse(serialized) as { payload: string };
      tamperedEnvelope.payload = `${tamperedEnvelope.payload[0] === 'A' ? 'B' : 'A'}${tamperedEnvelope.payload.slice(1)}`;
      await expect(
        inspectEncryptedFinancialBackup(JSON.stringify(tamperedEnvelope), PASSWORD),
      ).rejects.toThrow('Check the passphrase and file integrity');
    } finally {
      database.close();
    }
  });

  it('restores a validated snapshot atomically and preserves local PIN preferences', async () => {
    const source = await createDatabase();
    const destination = await createDatabase();
    try {
      await insertAccount(source.db, 'source-account', 'Source account', 2500);
      await source.db.runAsync(
        `INSERT INTO app_preferences (preference_key, preference_value)
         VALUES ('appearance', 'DARK')`,
      );
      await insertAccount(destination.db, 'local-account', 'Local account', 900);
      await destination.db.runAsync(
        `INSERT INTO app_preferences (preference_key, preference_value)
         VALUES ('lockTimeout', 'AFTER_5_MINUTES')`,
      );

      const serialized = await createEncryptedFinancialBackup(source.db, PASSWORD);
      const validated = await inspectEncryptedFinancialBackup(serialized, PASSWORD);
      await restoreFinancialData(destination.db, validated);

      const restored = await readFinancialDataSnapshot(destination.db);
      expect(restored.accounts.map(({ id }) => id)).toEqual(['source-account']);
      expect(restored.preferences).toEqual([
        { preference_key: 'appearance', preference_value: 'DARK' },
      ]);
      expect(
        await destination.raw.getFirstAsync<{ preference_value: string }>(
          `SELECT preference_value FROM app_preferences WHERE preference_key = 'lockTimeout'`,
        ),
      ).toEqual({ preference_value: 'AFTER_5_MINUTES' });
      expect(
        await destination.raw.getFirstAsync<{ name: string }>(
          `SELECT name FROM sqlite_master WHERE type = 'trigger'
           AND name = 'transactions_are_append_only_delete'`,
        ),
      ).toEqual({ name: 'transactions_are_append_only_delete' });
    } finally {
      source.close();
      destination.close();
    }
  });

  it('round trips deleted accounts and their ledger through encrypted backups', async () => {
    const source = await createDatabase();
    const destination = await createDatabase();
    try {
      await insertAccount(source.db, 'deleted-cash', 'Deleted cash account', 2_500);
      await source.db.runAsync(
        `UPDATE accounts SET deleted_at = ?, updated_at = ? WHERE id = ?`,
        '2024-02-01T12:00:00.000Z',
        '2024-02-01T12:00:00.000Z',
        'deleted-cash',
      );

      const serialized = await createEncryptedFinancialBackup(source.db, PASSWORD);
      const validated = await inspectEncryptedFinancialBackup(serialized, PASSWORD);
      expect(validated.preview.balanceCentavos).toBe(0);
      await restoreFinancialData(destination.db, validated);

      expect(await destination.raw.getFirstAsync<{ deleted_at: string | null }>(
        `SELECT deleted_at FROM accounts WHERE id = 'deleted-cash'`,
      )).toEqual({ deleted_at: '2024-02-01T12:00:00.000Z' });
      expect(await destination.raw.getFirstAsync<{ count: number }>(
        `SELECT COUNT(*) AS count FROM transactions WHERE account_id = 'deleted-cash'`,
      )).toEqual({ count: 1 });
    } finally {
      source.close();
      destination.close();
    }
  });

  it('round trips synthetic classifications, transfers, revisions, archives, deleted history, and monthly totals', async () => {
    const source = await createDatabase();
    const destination = await createDatabase();
    const january = '2024-01-01T00:00:00.000Z';
    const february = '2024-02-02T00:00:00.000Z';

    async function addAccount(
      id: string,
      accountType: string,
      classification: string,
      opening: number,
      state: 'active' | 'archived' | 'deleted' = 'active',
    ) {
      await source.db.runAsync(
        `INSERT INTO accounts (
          id, name, account_type, classification, color, icon, is_archived,
          created_at, updated_at, archived_at, deleted_at
        ) VALUES (?, ?, ?, ?, '#14532D', NULL, ?, ?, ?, ?, ?)`,
        id,
        `Synthetic ${id}`,
        accountType,
        classification,
        state === 'archived' ? 1 : 0,
        january,
        state === 'active' ? january : february,
        state === 'archived' ? february : null,
        state === 'deleted' ? february : null,
      );
      await source.db.runAsync(
        `INSERT INTO transactions (
          id, type, account_id, related_account_id, amount_centavos,
          occurred_at, created_at, note, category, updated_at, voided_at
        ) VALUES (?, 'OPENING_BALANCE', ?, NULL, ?, ?, ?, NULL, NULL, NULL, NULL)`,
        `opening-${id}`,
        id,
        opening,
        january,
        january,
      );
    }

    async function addTransaction(
      id: string,
      type: 'ADD' | 'SUBTRACT' | 'TRANSFER',
      accountId: string,
      amount: number,
      options: {
        relatedAccountId?: string;
        category?: string;
        voidedAt?: string;
        updatedAt?: string;
      } = {},
    ) {
      await source.db.runAsync(
        `INSERT INTO transactions (
          id, type, account_id, related_account_id, amount_centavos,
          occurred_at, created_at, note, category, updated_at, voided_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
        id,
        type,
        accountId,
        options.relatedAccountId ?? null,
        amount,
        january,
        january,
        options.category ?? null,
        options.updatedAt ?? null,
        options.voidedAt ?? null,
      );
    }

    try {
      await addAccount('current-bank', 'TRADITIONAL_BANK', 'CURRENT', 100_000);
      await addAccount('savings-wallet', 'E_WALLET', 'SAVINGS', 50_000);
      await addAccount('physical-cash', 'PHYSICAL_CASH', 'CURRENT', 2_000);
      await addAccount('archived-bank', 'DIGITAL_BANK', 'CURRENT', 1_000);
      await addAccount('deleted-wallet', 'E_WALLET', 'SAVINGS', 3_000);
      await addTransaction('bank-add', 'ADD', 'current-bank', 10_000, {
        category: 'Salary',
        updatedAt: january,
      });
      await addTransaction('wallet-subtract', 'SUBTRACT', 'savings-wallet', 2_500, {
        category: 'Food',
      });
      await addTransaction('bank-transfer', 'TRANSFER', 'current-bank', 5_000, {
        relatedAccountId: 'savings-wallet',
      });
      await addTransaction('cash-voided-add', 'ADD', 'physical-cash', 700, {
        category: 'Gift',
        voidedAt: january,
      });
      await addTransaction('archived-empty', 'SUBTRACT', 'archived-bank', 1_000, {
        category: 'Bills',
      });
      await addTransaction('deleted-add', 'ADD', 'deleted-wallet', 500, {
        category: 'Allowance',
      });
      await source.db.runAsync(
        `UPDATE accounts SET is_archived = 1, archived_at = ?, updated_at = ?
         WHERE id = 'archived-bank'`,
        february,
        february,
      );
      await source.db.runAsync(
        `UPDATE accounts SET deleted_at = ?, updated_at = ? WHERE id = 'deleted-wallet'`,
        february,
        february,
      );
      await source.db.runAsync(
        `INSERT INTO transaction_revisions (
          id, transaction_id, modification_type, previous_values, new_values, changed_at
        ) VALUES (?, ?, 'EDIT', ?, ?, ?)`,
        'revision-bank-add',
        'bank-add',
        JSON.stringify({
          id: 'bank-add',
          type: 'ADD',
          accountId: 'current-bank',
          accountName: 'Synthetic current-bank',
          relatedAccountId: null,
          relatedAccountName: null,
          amountCentavos: 9_000,
          occurredAt: january,
          createdAt: january,
          updatedAt: january,
          voidedAt: null,
          category: 'Salary',
          note: null,
        }),
        JSON.stringify({
          id: 'bank-add',
          type: 'ADD',
          accountId: 'current-bank',
          accountName: 'Synthetic current-bank',
          relatedAccountId: null,
          relatedAccountName: null,
          amountCentavos: 10_000,
          occurredAt: january,
          createdAt: january,
          updatedAt: january,
          voidedAt: null,
          category: 'Salary',
          note: null,
        }),
        january,
      );
      await source.db.runAsync(
        `INSERT INTO app_preferences (preference_key, preference_value)
         VALUES ('appearance', 'DARK')`,
      );
      await insertAccount(destination.db, 'destination-only', 'Destination only', 321);

      const backup = await createEncryptedFinancialBackup(source.db, PASSWORD);
      const validated = await inspectEncryptedFinancialBackup(backup, PASSWORD);
      await restoreFinancialData(destination.db, validated);
      await restoreFinancialData(destination.db, validated);

      const snapshot = await readFinancialDataSnapshot(destination.db);
      expect(snapshot.accounts.map(({ id }) => id)).toEqual([
        'archived-bank', 'current-bank', 'deleted-wallet', 'physical-cash', 'savings-wallet',
      ]);
      expect(snapshot.transactions).toHaveLength(11);
      expect(snapshot.revisions).toEqual([
        expect.objectContaining({ id: 'revision-bank-add', transaction_id: 'bank-add' }),
      ]);
      expect(snapshot.accounts.find(({ id }) => id === 'physical-cash')?.classification).toBe('CURRENT');
      expect(snapshot.accounts.find(({ id }) => id === 'archived-bank')).toMatchObject({
        is_archived: 1,
        archived_at: february,
      });
      expect(snapshot.accounts.find(({ id }) => id === 'deleted-wallet')?.deleted_at).toBe(february);
      expect(snapshot.transactions.find(({ id }) => id === 'bank-transfer')).toMatchObject({
        account_id: 'current-bank',
        related_account_id: 'savings-wallet',
        amount_centavos: 5_000,
      });

      const financialSummary = calculateFinancialSummary(await getAccounts(destination.db));
      expect(financialSummary).toEqual({
        overallCentavos: 159_500,
        currentCentavos: 105_000,
        savingsCentavos: 52_500,
        physicalCashCentavos: 2_000,
        accountCount: 3,
      });
      expect(financialSummary.overallCentavos).toBe(
        financialSummary.currentCentavos + financialSummary.savingsCentavos +
          financialSummary.physicalCashCentavos,
      );
      expect(await getMonthlyFinancialSummary(destination.db, january, february)).toEqual({
        openingBalanceCentavos: 0,
        moneyAddedCentavos: 10_500,
        moneyDeductedCentavos: 3_500,
        initialBalancesIntroducedCentavos: 156_000,
        internalTransfersCentavos: 5_000,
        netMovementCentavos: 7_000,
        closingBalanceCentavos: 163_000,
      });
    } finally {
      source.close();
      destination.close();
    }
  });

  it('rejects duplicate identifiers and invalid transaction relationships before replacing local data', async () => {
    const source = await createDatabase();
    const destination = await createDatabase();
    try {
      await insertAccount(source.db, 'source-account', 'Source account', 2500);
      await insertAccount(destination.db, 'keep-account', 'Keep account', 900);
      await source.db.runAsync(
        `INSERT INTO transactions (
          id, type, account_id, related_account_id, amount_centavos,
          occurred_at, created_at, note, category, updated_at, voided_at
        ) VALUES ('source-add', 'ADD', 'source-account', NULL, 50, ?, ?, NULL, 'Gift', NULL, NULL)`,
        ACCOUNT_CREATED,
        ACCOUNT_CREATED,
      );
      const backup = await createEncryptedFinancialBackup(source.db, PASSWORD);
      const validated = await inspectEncryptedFinancialBackup(backup, PASSWORD);

      const duplicateAccount = {
        ...validated,
        snapshot: {
          ...validated.snapshot,
          accounts: [...validated.snapshot.accounts, { ...validated.snapshot.accounts[0]! }],
        },
      };
      await expect(restoreFinancialData(destination.db, duplicateAccount)).rejects.toThrow(
        'duplicate account identifiers',
      );
      expect((await readFinancialDataSnapshot(destination.db)).accounts.map(({ id }) => id)).toEqual([
        'keep-account',
      ]);

      const invalidRelationship = {
        ...validated,
        snapshot: {
          ...validated.snapshot,
          transactions: validated.snapshot.transactions.map((transaction) =>
            transaction.type === 'OPENING_BALANCE'
              ? transaction
              : { ...transaction, related_account_id: 'missing-account' },
          ),
        },
      };
      await expect(restoreFinancialData(destination.db, invalidRelationship)).rejects.toThrow(
        'invalid account relationships',
      );
      expect((await readFinancialDataSnapshot(destination.db)).accounts.map(({ id }) => id)).toEqual([
        'keep-account',
      ]);
    } finally {
      source.close();
      destination.close();
    }
  });

  it('rejects malformed envelopes, unsupported versions, and modified authentication tags', async () => {
    const database = await createDatabase();
    try {
      await insertAccount(database.db, 'cash');
      const serialized = await createEncryptedFinancialBackup(database.db, PASSWORD);
      const envelope = JSON.parse(serialized) as {
        formatVersion: number;
        databaseVersion: number;
        payload: string;
      };

      await expect(inspectEncryptedFinancialBackup('{broken json', PASSWORD)).rejects.toThrow(
        'not a readable Virave backup',
      );
      await expect(
        inspectEncryptedFinancialBackup(JSON.stringify({ ...envelope, formatVersion: 99 }), PASSWORD),
      ).rejects.toThrow('not supported');
      await expect(
        inspectEncryptedFinancialBackup(JSON.stringify({ ...envelope, databaseVersion: 99 }), PASSWORD),
      ).rejects.toThrow('not supported');

      const payload = Buffer.from(envelope.payload, 'base64');
      payload[payload.length - 1] = payload[payload.length - 1]! ^ 0x01;
      await expect(
        inspectEncryptedFinancialBackup(JSON.stringify({ ...envelope, payload: payload.toString('base64') }), PASSWORD),
      ).rejects.toThrow('passphrase and file integrity');
    } finally {
      database.close();
    }
  });

  it('rolls back a failed restore and reinstates its mutation guards', async () => {
    const source = await createDatabase();
    const destination = await createDatabase();
    try {
      await insertAccount(source.db, 'source-account');
      await insertAccount(destination.db, 'kept-account');
      const backup = await createEncryptedFinancialBackup(source.db, PASSWORD);
      const validated = await inspectEncryptedFinancialBackup(backup, PASSWORD);
      await destination.db.execAsync(`
        CREATE TRIGGER reject_restore BEFORE INSERT ON accounts
        BEGIN
          SELECT RAISE(ABORT, 'test restore failure');
        END;
      `);

      await expect(restoreFinancialData(destination.db, validated)).rejects.toThrow(
        'test restore failure',
      );
      expect((await readFinancialDataSnapshot(destination.db)).accounts.map(({ id }) => id)).toEqual([
        'kept-account',
      ]);
      expect(
        await destination.raw.getFirstAsync<{ name: string }>(
          `SELECT name FROM sqlite_master WHERE type = 'trigger'
           AND name = 'transactions_are_append_only_delete'`,
        ),
      ).toEqual({ name: 'transactions_are_append_only_delete' });
    } finally {
      source.close();
      destination.close();
    }
  });

  it('resets ledger records while retaining application settings and reports invalid history', async () => {
    const database = await createDatabase();
    try {
      await insertAccount(database.db, 'cash');
      await database.db.runAsync(
        `INSERT INTO app_preferences (preference_key, preference_value)
         VALUES ('lockTimeout', 'AFTER_5_MINUTES')`,
      );
      await resetFinancialData(database.db);

      expect(await readFinancialDataSnapshot(database.db)).toEqual({
        accounts: [],
        transactions: [],
        revisions: [],
        preferences: [],
      });
      expect(
        await database.raw.getFirstAsync<{ preference_value: string }>(
          `SELECT preference_value FROM app_preferences WHERE preference_key = 'lockTimeout'`,
        ),
      ).toEqual({ preference_value: 'AFTER_5_MINUTES' });

      await insertAccount(database.db, 'cash', 'Cash', 100);
      await database.db.runAsync(
        `INSERT INTO transactions (
          id, type, account_id, related_account_id, amount_centavos,
          occurred_at, created_at, note, category, updated_at, voided_at
        ) VALUES ('overspend', 'SUBTRACT', 'cash', NULL, 200, ?, ?,
          NULL, 'Food', NULL, NULL)`,
        ACCOUNT_CREATED,
        ACCOUNT_CREATED,
      );
      const report = await verifyFinancialDataIntegrity(database.db);
      expect(report.ok).toBe(false);
      expect(report.issues).toContain('An account history would produce a negative balance.');
    } finally {
      database.close();
    }
  });

  it('filters CSV rows and neutralizes spreadsheet formulas', async () => {
    const database = await createDatabase();
    try {
      await insertAccount(database.db, 'cash', 'Cash');
      await database.db.runAsync(
        `INSERT INTO transactions (
          id, type, account_id, related_account_id, amount_centavos,
          occurred_at, created_at, note, category, updated_at, voided_at
        ) VALUES ('salary', 'ADD', 'cash', NULL, 12345, ?, ?, ?, 'Salary', NULL, NULL)`,
        '2024-01-15T04:00:00.000Z',
        '2024-01-15T04:00:00.000Z',
        '=HYPERLINK("https://example.invalid")',
      );
      await database.db.runAsync(
        `INSERT INTO transactions (
          id, type, account_id, related_account_id, amount_centavos,
          occurred_at, created_at, note, category, updated_at, voided_at
        ) VALUES ('february-salary', 'ADD', 'cash', NULL, 100, ?, ?, NULL, 'Salary', NULL, NULL)`,
        '2024-02-15T04:00:00.000Z',
        '2024-02-15T04:00:00.000Z',
      );

      const csv = await createFinancialCsv(database.db, {
        accountId: 'cash',
        month: { year: 2024, month: 1 },
      });
      expect(csv).toContain('"123.45"');
      expect(csv).toContain(`"'=HYPERLINK(""https://example.invalid"")"`);
      expect(csv).toContain('opening-cash');
      expect(csv).not.toContain('february-salary');
      expect(
        await createFinancialCsv(database.db, {
          accountId: 'missing-account',
          month: { year: 2024, month: 1 },
        }),
      ).not.toContain('salary');
    } finally {
      database.close();
    }
  });
});
