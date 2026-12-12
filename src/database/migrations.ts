import type { SQLiteDatabase } from 'expo-sqlite';

import { isDevelopmentVariant } from '@/utils/app-variant';

export const DATABASE_NAME = isDevelopmentVariant()
  ? 'financialtracker-dev.db'
  : 'financialtracker.db';
export const DATABASE_VERSION = 6;

export async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');

  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion > DATABASE_VERSION) {
    throw new Error(
      `Database version ${currentVersion} is newer than this app supports (${DATABASE_VERSION}).`,
    );
  }

  if (currentVersion === DATABASE_VERSION) {
    return;
  }

  await db.withTransactionAsync(async () => {
    if (currentVersion < 1) {
      await db.execAsync(`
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
    }

    if (currentVersion < 2) {
      await db.execAsync(`
        ALTER TABLE transactions ADD COLUMN category TEXT CHECK (
          category IS NULL OR category IN (
            'Salary', 'Allowance', 'Interest', 'Gift', 'Refund', 'Food',
            'Transportation', 'Bills', 'Shopping', 'Entertainment',
            'Health', 'Education', 'Other'
          )
        );

        CREATE INDEX transactions_recent_idx
          ON transactions(occurred_at DESC, created_at DESC, id DESC)
          WHERE type <> 'OPENING_BALANCE';

        CREATE TRIGGER transactions_positive_amount
          BEFORE INSERT ON transactions
          WHEN NEW.type <> 'OPENING_BALANCE' AND NEW.amount_centavos <= 0
          BEGIN
            SELECT RAISE(ABORT, 'financial transaction amount must be positive');
          END;

        CREATE TRIGGER transactions_active_accounts_only
          BEFORE INSERT ON transactions
          WHEN NEW.type <> 'OPENING_BALANCE' AND (
            EXISTS (
              SELECT 1 FROM accounts
              WHERE id = NEW.account_id AND is_archived = 1
            ) OR EXISTS (
              SELECT 1 FROM accounts
              WHERE id = NEW.related_account_id AND is_archived = 1
            )
          )
          BEGIN
            SELECT RAISE(ABORT, 'financial transactions require active accounts');
          END;

        CREATE TRIGGER transactions_are_append_only_update
          BEFORE UPDATE ON transactions
          BEGIN
            SELECT RAISE(ABORT, 'financial ledger records cannot be changed');
          END;

        CREATE TRIGGER transactions_are_append_only_delete
          BEFORE DELETE ON transactions
          BEGIN
            SELECT RAISE(ABORT, 'financial ledger records cannot be deleted');
          END;

        PRAGMA user_version = 2;
      `);
    }

    if (currentVersion < 3) {
      await db.execAsync(`
        DROP TRIGGER transactions_are_append_only_update;

        ALTER TABLE transactions ADD COLUMN updated_at TEXT;
        ALTER TABLE transactions ADD COLUMN voided_at TEXT;

        CREATE TABLE transaction_revisions (
          id TEXT PRIMARY KEY NOT NULL,
          transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
          modification_type TEXT NOT NULL CHECK (modification_type IN ('EDIT', 'DELETE')),
          previous_values TEXT NOT NULL,
          new_values TEXT NOT NULL,
          changed_at TEXT NOT NULL
        );

        CREATE INDEX transaction_revisions_history_idx
          ON transaction_revisions(transaction_id, changed_at DESC, id DESC);
        DROP INDEX transactions_recent_idx;
        CREATE INDEX transactions_recent_idx
          ON transactions(occurred_at DESC, created_at DESC, id DESC)
          WHERE type <> 'OPENING_BALANCE' AND voided_at IS NULL;
        CREATE INDEX transactions_account_active_date_idx
          ON transactions(account_id, occurred_at DESC, created_at DESC, id DESC)
          WHERE voided_at IS NULL;
        CREATE INDEX transactions_related_active_date_idx
          ON transactions(related_account_id, occurred_at DESC, created_at DESC, id DESC)
          WHERE voided_at IS NULL;
        CREATE INDEX transactions_type_active_date_idx
          ON transactions(type, occurred_at DESC, created_at DESC, id DESC)
          WHERE voided_at IS NULL;
        CREATE INDEX transactions_category_active_date_idx
          ON transactions(category, occurred_at DESC, id DESC)
          WHERE voided_at IS NULL;
        CREATE INDEX transactions_voided_date_idx
          ON transactions(occurred_at DESC, created_at DESC, id DESC)
          WHERE voided_at IS NOT NULL;

        CREATE TRIGGER transactions_identity_immutable
          BEFORE UPDATE ON transactions
          WHEN OLD.type = 'OPENING_BALANCE'
            OR NEW.id <> OLD.id
            OR NEW.type <> OLD.type
            OR NEW.created_at <> OLD.created_at
          BEGIN
            SELECT RAISE(ABORT, 'transaction identity and opening balances cannot be changed');
          END;

        CREATE TRIGGER transactions_update_positive_amount
          BEFORE UPDATE ON transactions
          WHEN NEW.type <> 'OPENING_BALANCE' AND (
            typeof(NEW.amount_centavos) <> 'integer' OR NEW.amount_centavos <= 0
          )
          BEGIN
            SELECT RAISE(ABORT, 'financial transaction amount must be positive');
          END;

        CREATE TRIGGER transactions_update_active_accounts
          BEFORE UPDATE ON transactions
          WHEN NEW.type <> 'OPENING_BALANCE' AND (
            EXISTS (
              SELECT 1 FROM accounts
              WHERE id = NEW.account_id AND is_archived = 1
            ) OR EXISTS (
              SELECT 1 FROM accounts
              WHERE id = NEW.related_account_id AND is_archived = 1
            )
          )
          BEGIN
            SELECT RAISE(ABORT, 'financial transactions require active accounts');
          END;

        CREATE TRIGGER transactions_revisions_are_append_only_update
          BEFORE UPDATE ON transaction_revisions
          BEGIN
            SELECT RAISE(ABORT, 'transaction revisions cannot be changed');
          END;

        CREATE TRIGGER transactions_revisions_are_append_only_delete
          BEFORE DELETE ON transaction_revisions
          BEGIN
            SELECT RAISE(ABORT, 'transaction revisions cannot be deleted');
          END;

        PRAGMA user_version = 3;
      `);
    }

    if (currentVersion < 4) {
      await db.execAsync(`
        CREATE TABLE app_preferences (
          preference_key TEXT PRIMARY KEY NOT NULL,
          preference_value TEXT NOT NULL
        );

        PRAGMA user_version = 4;
      `);
    }

    if (currentVersion < 5) {
      const beforeCounts = await db.getFirstAsync<{ accounts: number; transactions: number }>(
        `SELECT (SELECT COUNT(*) FROM accounts) AS accounts,
                (SELECT COUNT(*) FROM transactions) AS transactions`,
      );
      const balanceRows = await db.getAllAsync<{ balance: string }>(`
        SELECT CAST(COALESCE(SUM(
          CASE
            WHEN t.type IN ('OPENING_BALANCE', 'ADD') THEN t.amount_centavos
            WHEN t.type IN ('SUBTRACT', 'TRANSFER') THEN -t.amount_centavos
            ELSE 0
          END
        ), 0) AS TEXT) AS balance
        FROM accounts a
        LEFT JOIN transactions t ON t.account_id = a.id AND t.voided_at IS NULL
        GROUP BY a.id
        UNION ALL
        SELECT CAST(COALESCE(SUM(t.amount_centavos), 0) AS TEXT) AS balance
        FROM transactions t
        WHERE t.type = 'TRANSFER' AND t.voided_at IS NULL
      `);
      const totalBefore = balanceRows.reduce((total, row) => total + BigInt(row.balance), 0n);

      await db.execAsync(`
        UPDATE accounts
        SET classification = 'CURRENT'
        WHERE account_type = 'PHYSICAL_CASH' AND classification <> 'CURRENT';

        CREATE TRIGGER accounts_classification_valid_insert
          BEFORE INSERT ON accounts
          WHEN NEW.account_type = 'PHYSICAL_CASH' AND NEW.classification <> 'CURRENT'
          BEGIN
            SELECT RAISE(ABORT, 'physical cash accounts use the physical cash classification');
          END;

        CREATE TRIGGER accounts_classification_valid_update
          BEFORE UPDATE OF account_type, classification ON accounts
          WHEN NEW.account_type = 'PHYSICAL_CASH' AND NEW.classification <> 'CURRENT'
          BEGIN
            SELECT RAISE(ABORT, 'physical cash accounts use the physical cash classification');
          END;

        PRAGMA user_version = 5;
      `);

      const afterCounts = await db.getFirstAsync<{ accounts: number; transactions: number }>(
        `SELECT (SELECT COUNT(*) FROM accounts) AS accounts,
                (SELECT COUNT(*) FROM transactions) AS transactions`,
      );
      const afterBalanceRows = await db.getAllAsync<{ balance: string }>(`
        SELECT CAST(COALESCE(SUM(
          CASE
            WHEN t.type IN ('OPENING_BALANCE', 'ADD') THEN t.amount_centavos
            WHEN t.type IN ('SUBTRACT', 'TRANSFER') THEN -t.amount_centavos
            ELSE 0
          END
        ), 0) AS TEXT) AS balance
        FROM accounts a
        LEFT JOIN transactions t ON t.account_id = a.id AND t.voided_at IS NULL
        GROUP BY a.id
        UNION ALL
        SELECT CAST(COALESCE(SUM(t.amount_centavos), 0) AS TEXT) AS balance
        FROM transactions t
        WHERE t.type = 'TRANSFER' AND t.voided_at IS NULL
      `);
      const totalAfter = afterBalanceRows.reduce((total, row) => total + BigInt(row.balance), 0n);
      if (
        !beforeCounts || !afterCounts ||
        beforeCounts.accounts !== afterCounts.accounts ||
        beforeCounts.transactions !== afterCounts.transactions ||
        totalBefore !== totalAfter
      ) {
        throw new Error('Account classification migration changed financial records or balances.');
      }
    }

    if (currentVersion < 6) {
      await db.execAsync(`
        ALTER TABLE accounts ADD COLUMN deleted_at TEXT;
        CREATE INDEX accounts_active_deleted_archive_name_idx
          ON accounts(is_archived, name) WHERE deleted_at IS NULL;

        DROP TRIGGER transactions_active_accounts_only;
        CREATE TRIGGER transactions_active_accounts_only
          BEFORE INSERT ON transactions
          WHEN NEW.type <> 'OPENING_BALANCE' AND (
            EXISTS (
              SELECT 1 FROM accounts
              WHERE id = NEW.account_id AND (is_archived = 1 OR deleted_at IS NOT NULL)
            ) OR EXISTS (
              SELECT 1 FROM accounts
              WHERE id = NEW.related_account_id AND (is_archived = 1 OR deleted_at IS NOT NULL)
            )
          )
          BEGIN
            SELECT RAISE(ABORT, 'financial transactions require active accounts');
          END;

        DROP TRIGGER transactions_update_active_accounts;
        CREATE TRIGGER transactions_update_active_accounts
          BEFORE UPDATE ON transactions
          WHEN NEW.type <> 'OPENING_BALANCE' AND (
            EXISTS (
              SELECT 1 FROM accounts
              WHERE id = NEW.account_id AND (is_archived = 1 OR deleted_at IS NOT NULL)
            ) OR EXISTS (
              SELECT 1 FROM accounts
              WHERE id = NEW.related_account_id AND (is_archived = 1 OR deleted_at IS NOT NULL)
            )
          )
          BEGIN
            SELECT RAISE(ABORT, 'financial transactions require active accounts');
          END;

        PRAGMA user_version = 6;
      `);
    }
  });
}
