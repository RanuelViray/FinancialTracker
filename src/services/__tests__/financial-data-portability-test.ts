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
        Uint8Array.from(
          Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]),
        ),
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
      decipher.setAuthTag(bytes.subarray(12, 28));
      return Uint8Array.from(
        Buffer.concat([
          decipher.update(bytes.subarray(28)),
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
const { createFinancialCsv } =
  require('@/services/financial-csv') as typeof import('@/services/financial-csv');
const { readFinancialDataSnapshot } =
  require('@/services/financial-data') as typeof import('@/services/financial-data');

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
