import { createSQLiteTestDatabase } from '@/test-utils/SQLiteTestDatabase';
import { initializeDatabase } from '@/database/migrations';

describe('SQLite schema migrations', () => {
  it('creates an empty schema for a new installation', async () => {
    const testDatabase = createSQLiteTestDatabase();
    const { db, raw } = testDatabase;

    try {
      await initializeDatabase(db);

      for (const table of ['accounts', 'transactions', 'transaction_revisions', 'app_preferences']) {
        const row = await raw.getFirstAsync<{ count: number }>(
          `SELECT COUNT(*) AS count FROM ${table}`,
        );
        expect(row?.count).toBe(0);
      }
    } finally {
      testDatabase.close();
    }
  });

  it('upgrades a version 1 database without changing its opening-balance ledger', async () => {
    const testDatabase = createSQLiteTestDatabase();
    const { db, raw } = testDatabase;
    const createdAt = '2024-01-02T03:04:05.000Z';

    try {
      await raw.execAsync(`
        CREATE TABLE accounts (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
          account_type TEXT NOT NULL CHECK (
            account_type IN ('TRADITIONAL_BANK', 'DIGITAL_BANK', 'E_WALLET', 'PHYSICAL_CASH', 'OTHER')
          ),
          classification TEXT NOT NULL CHECK (classification IN ('CURRENT', 'SAVINGS')),
          color TEXT NOT NULL CHECK (length(color) = 7 AND substr(color, 1, 1) = '#'),
          icon TEXT CHECK (icon IS NULL OR icon IN ('wallet', 'bank', 'cash', 'card')),
          is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          archived_at TEXT,
          CHECK (
            (is_archived = 0 AND archived_at IS NULL) OR
            (is_archived = 1 AND archived_at IS NOT NULL)
          )
        );
        CREATE TABLE transactions (
          id TEXT PRIMARY KEY NOT NULL,
          type TEXT NOT NULL CHECK (
            type IN ('OPENING_BALANCE', 'ADD', 'SUBTRACT', 'TRANSFER')
          ),
          account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
          related_account_id TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
          amount_centavos INTEGER NOT NULL CHECK (
            typeof(amount_centavos) = 'integer' AND amount_centavos >= 0
          ),
          occurred_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          note TEXT,
          CHECK (
            (type = 'TRANSFER' AND related_account_id IS NOT NULL AND related_account_id != account_id) OR
            (type != 'TRANSFER' AND related_account_id IS NULL)
          )
        );
        CREATE UNIQUE INDEX opening_balance_account_unique
          ON transactions(account_id) WHERE type = 'OPENING_BALANCE';
        CREATE INDEX accounts_archive_name_idx ON accounts(is_archived, name);
        CREATE INDEX transactions_account_date_idx ON transactions(account_id, occurred_at);
        CREATE INDEX transactions_related_account_date_idx
          ON transactions(related_account_id, occurred_at);
        PRAGMA user_version = 1;
      `);
      await raw.runAsync(
        `INSERT INTO accounts (
          id, name, account_type, classification, color, icon, is_archived,
          created_at, updated_at, archived_at
        ) VALUES ('legacy-account', 'Existing account', 'DIGITAL_BANK', 'CURRENT',
          '#14532D', NULL, 0, ?, ?, NULL)`,
        createdAt,
        createdAt,
      );
      await raw.runAsync(
        `INSERT INTO transactions (
          id, type, account_id, related_account_id, amount_centavos,
          occurred_at, created_at, note
        ) VALUES ('legacy-opening', 'OPENING_BALANCE', 'legacy-account', NULL,
          12345, ?, ?, NULL)`,
        createdAt,
        createdAt,
      );
      await raw.runAsync(
        `INSERT INTO accounts (
          id, name, account_type, classification, color, icon, is_archived,
          created_at, updated_at, archived_at
        ) VALUES ('legacy-cash', 'Physical Cash', 'PHYSICAL_CASH', 'SAVINGS',
          '#14532D', 'cash', 0, ?, ?, NULL)`,
        createdAt,
        createdAt,
      );
      await raw.runAsync(
        `INSERT INTO transactions (
          id, type, account_id, related_account_id, amount_centavos,
          occurred_at, created_at, note
        ) VALUES ('legacy-cash-opening', 'OPENING_BALANCE', 'legacy-cash', NULL,
          200, ?, ?, NULL)`,
        createdAt,
        createdAt,
      );
      const countsBefore = await raw.getFirstAsync<{ accounts: number; transactions: number }>(
        `SELECT (SELECT COUNT(*) FROM accounts) AS accounts,
                (SELECT COUNT(*) FROM transactions) AS transactions`,
      );

      await initializeDatabase(db);

      expect(await raw.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({
        user_version: 6,
      });
      expect(
        await raw.getFirstAsync<{
          id: string;
          type: string;
          amount_centavos: number;
          category: string | null;
          updated_at: string | null;
          voided_at: string | null;
        }>(
          `SELECT id, type, amount_centavos, category, updated_at, voided_at
           FROM transactions WHERE id = 'legacy-opening'`,
        ),
      ).toEqual({
        id: 'legacy-opening',
        type: 'OPENING_BALANCE',
        amount_centavos: 12345,
        category: null,
        updated_at: null,
        voided_at: null,
      });
      expect(
        await raw.getFirstAsync<{ name: string }>(
          `SELECT name FROM accounts WHERE id = 'legacy-account'`,
        ),
      ).toEqual({ name: 'Existing account' });
      expect(
        await raw.getFirstAsync<{ deleted_at: string | null }>(
          `SELECT deleted_at FROM accounts WHERE id = 'legacy-account'`,
        ),
      ).toEqual({ deleted_at: null });
      expect(
        await raw.getFirstAsync<{ classification: string }>(
          `SELECT classification FROM accounts WHERE id = 'legacy-cash'`,
        ),
      ).toEqual({ classification: 'CURRENT' });
      expect(await raw.getFirstAsync<{ accounts: number; transactions: number }>(
        `SELECT (SELECT COUNT(*) FROM accounts) AS accounts,
                (SELECT COUNT(*) FROM transactions) AS transactions`,
      )).toEqual(countsBefore);
      await expect(raw.runAsync(
        `UPDATE accounts SET classification = 'SAVINGS' WHERE id = 'legacy-cash'`,
      )).rejects.toThrow('physical cash accounts use the physical cash classification');
    } finally {
      testDatabase.close();
    }
  });
});
