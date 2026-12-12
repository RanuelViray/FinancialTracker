import type { SQLiteDatabase } from 'expo-sqlite';

import { withDatabaseAccess, withDatabaseTransaction } from '@/database/access';
import type { Account, AccountClassification, AccountIcon, AccountType } from '@/types/finance';

type AccountRow = {
  id: string;
  name: string;
  account_type: string;
  classification: string;
  color: string;
  icon: string | null;
  is_archived: number;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  deleted_at: string | null;
  balance_centavos: string;
};

type PersistedAccount = Omit<Account, 'balanceCentavos'> & {
  initialBalanceCentavos: number;
  openingTransactionId: string;
};

type AccountMetadata = Pick<
  Account,
  'id' | 'name' | 'accountType' | 'classification' | 'color' | 'icon'
> & { updatedAt: string };

export type AccountDeletionAssessment = {
  account: Account;
  transactionCount: number;
};

const ACCOUNT_SELECT = `
  SELECT
    a.id,
    a.name,
    a.account_type,
    a.classification,
    a.color,
    a.icon,
    a.is_archived,
    a.created_at,
    a.updated_at,
    a.archived_at,
    a.deleted_at,
    CAST(COALESCE(SUM(
      CASE
        WHEN t.id IS NULL THEN 0
        WHEN t.type IN ('OPENING_BALANCE', 'ADD') AND t.account_id = a.id THEN t.amount_centavos
        WHEN t.type IN ('SUBTRACT', 'TRANSFER') AND t.account_id = a.id THEN -t.amount_centavos
        WHEN t.type = 'TRANSFER' AND t.related_account_id = a.id THEN t.amount_centavos
        ELSE 0
      END
    ), 0) AS TEXT) AS balance_centavos
  FROM accounts a
  LEFT JOIN transactions t
    ON (t.account_id = a.id OR t.related_account_id = a.id)
    AND t.voided_at IS NULL
`;

function isAccountType(value: string): value is AccountType {
  return [
    'TRADITIONAL_BANK',
    'DIGITAL_BANK',
    'E_WALLET',
    'PHYSICAL_CASH',
    'OTHER',
  ].includes(value);
}

function isClassification(value: string): value is AccountClassification {
  return value === 'CURRENT' || value === 'SAVINGS';
}

function isAccountIcon(value: string): value is AccountIcon {
  return value === 'wallet' || value === 'bank' || value === 'cash' || value === 'card';
}

function parseBalance(value: string): number {
  const balance = Number(value);
  if (!Number.isSafeInteger(balance)) {
    throw new RangeError('Stored account balance exceeds the supported integer-centavo range.');
  }
  return balance;
}

function classificationForPersistence(
  accountType: AccountType,
  classification: AccountClassification,
  allowLegacyOther = false,
): 'CURRENT' | 'SAVINGS' {
  if (accountType === 'PHYSICAL_CASH') {
    if (classification !== 'PHYSICAL_CASH') {
      throw new Error('Physical Cash accounts cannot use Current or Savings classification.');
    }
    return 'CURRENT';
  }
  if (accountType === 'OTHER' && !allowLegacyOther) {
    throw new Error('New accounts must use a supported Bank, E-Wallet, or Physical Cash type.');
  }
  if (classification !== 'CURRENT' && classification !== 'SAVINGS') {
    throw new Error('Bank and E-Wallet accounts must use Current or Savings classification.');
  }
  return classification;
}

function mapAccount(row: AccountRow): Account {
  if (!isAccountType(row.account_type) || !isClassification(row.classification)) {
    throw new Error(`Account ${row.id} contains an unsupported account type or classification.`);
  }
  if (row.icon !== null && !isAccountIcon(row.icon)) {
    throw new Error(`Account ${row.id} contains an unsupported icon.`);
  }

  return {
    id: row.id,
    name: row.name,
    accountType: row.account_type,
    classification: row.account_type === 'PHYSICAL_CASH' ? 'PHYSICAL_CASH' : row.classification,
    color: row.color,
    icon: row.icon,
    isArchived: row.is_archived === 1,
    isDeleted: row.deleted_at !== null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
    deletedAt: row.deleted_at,
    balanceCentavos: parseBalance(row.balance_centavos),
  };
}

export async function getAccountsWithin(
  db: SQLiteDatabase,
  includeArchived = false,
): Promise<Account[]> {
  const rows = await db.getAllAsync<AccountRow>(
    `${ACCOUNT_SELECT}
     WHERE a.deleted_at IS NULL AND (? = 1 OR a.is_archived = 0)
     GROUP BY a.id
     ORDER BY a.is_archived ASC, a.name COLLATE NOCASE ASC`,
    includeArchived ? 1 : 0,
  );
  return rows.map(mapAccount);
}

export async function getAccountWithin(db: SQLiteDatabase, id: string): Promise<Account | null> {
  const row = await db.getFirstAsync<AccountRow>(
    `${ACCOUNT_SELECT}
     WHERE a.id = ?
     GROUP BY a.id`,
    id,
  );
  return row ? mapAccount(row) : null;
}

export async function getAccounts(
  db: SQLiteDatabase,
  includeArchived = false,
): Promise<Account[]> {
  return withDatabaseAccess(db, (database) => getAccountsWithin(database, includeArchived));
}

export async function getAccount(db: SQLiteDatabase, id: string): Promise<Account | null> {
  return withDatabaseAccess(db, (database) => getAccountWithin(database, id));
}

async function getAccountDeletionAssessmentWithin(
  database: SQLiteDatabase,
  id: string,
): Promise<AccountDeletionAssessment | null> {
  const account = await getAccountWithin(database, id);
  if (!account) {
    return null;
  }
  const history = await database.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) AS count FROM transactions
     WHERE account_id = ? OR related_account_id = ?`,
    id,
    id,
  );
  const transactionCount = history?.count ?? 0;
  return { account, transactionCount };
}

export async function getAccountDeletionAssessment(
  db: SQLiteDatabase,
  id: string,
): Promise<AccountDeletionAssessment | null> {
  return withDatabaseAccess(db, (database) => getAccountDeletionAssessmentWithin(database, id));
}

export async function softDeleteAccount(
  db: SQLiteDatabase,
  id: string,
  deletedAt: string,
  authorizationIsCurrent: () => boolean = () => true,
): Promise<void> {
  await withDatabaseTransaction(db, async (database) => {
    const account = await getAccountWithin(database, id);
    if (!account || account.isDeleted) {
      throw new Error('This account no longer exists.');
    }
    if (!authorizationIsCurrent()) {
      throw new Error('Account deletion was cancelled. No records were changed.');
    }
    const result = await database.runAsync(
      'UPDATE accounts SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
      deletedAt,
      deletedAt,
      id,
    );
    if (result.changes !== 1) {
      throw new Error('This account no longer exists.');
    }
  });
}

export async function createAccountWithOpeningBalance(
  db: SQLiteDatabase,
  account: PersistedAccount,
): Promise<void> {
  await withDatabaseTransaction(db, async (database) => {
    let activeTotalCentavos = 0;
    for (const existing of await getAccountsWithin(database)) {
      const nextTotal = activeTotalCentavos + existing.balanceCentavos;
      if (!Number.isSafeInteger(nextTotal)) {
        throw new RangeError('The existing overall balance exceeds the supported range.');
      }
      activeTotalCentavos = nextTotal;
    }
    if (!Number.isSafeInteger(activeTotalCentavos + account.initialBalanceCentavos)) {
      throw new RangeError('The new account would exceed the supported total balance range.');
    }

    await database.runAsync(
      `INSERT INTO accounts (
        id, name, account_type, classification, color, icon, is_archived,
        created_at, updated_at, archived_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, NULL)`,
      account.id,
      account.name,
      account.accountType,
      classificationForPersistence(account.accountType, account.classification),
      account.color,
      account.icon,
      account.createdAt,
      account.updatedAt,
    );
    await database.runAsync(
      `INSERT INTO transactions (
        id, type, account_id, related_account_id, amount_centavos, occurred_at, created_at, note
      ) VALUES (?, 'OPENING_BALANCE', ?, NULL, ?, ?, ?, NULL)`,
      account.openingTransactionId,
      account.id,
      account.initialBalanceCentavos,
      account.createdAt,
      account.createdAt,
    );
  });
}

export async function updateAccountMetadata(
  db: SQLiteDatabase,
  metadata: AccountMetadata,
): Promise<void> {
  await withDatabaseTransaction(db, async (database) => {
    const account = await getAccountWithin(database, metadata.id);
    if (!account || account.isDeleted) {
      throw new Error('The account no longer exists.');
    }
    const result = await database.runAsync(
      `UPDATE accounts
       SET name = ?, account_type = ?, classification = ?, color = ?, icon = ?, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`,
      metadata.name,
      metadata.accountType,
      classificationForPersistence(
        metadata.accountType,
        metadata.classification,
        account?.accountType === 'OTHER' && metadata.accountType === 'OTHER',
      ),
      metadata.color,
      metadata.icon,
      metadata.updatedAt,
      metadata.id,
    );
    if (result.changes !== 1) {
      throw new Error('The account no longer exists.');
    }
  });
}

export async function archiveZeroBalanceAccount(
  db: SQLiteDatabase,
  id: string,
  archivedAt: string,
): Promise<void> {
  await withDatabaseTransaction(db, async (database) => {
    const account = await getAccountWithin(database, id);
    if (!account) {
      throw new Error('The account no longer exists.');
    }
    if (account.isDeleted) {
      throw new Error('Deleted accounts cannot be archived.');
    }
    if (account.isArchived) {
      return;
    }
    if (account.balanceCentavos !== 0) {
      throw new Error('An account must have a zero balance before it can be archived.');
    }

    await database.runAsync(
      `UPDATE accounts SET is_archived = 1, archived_at = ?, updated_at = ? WHERE id = ?`,
      archivedAt,
      archivedAt,
      id,
    );
  });
}

export async function restoreArchivedAccount(
  db: SQLiteDatabase,
  id: string,
  updatedAt: string,
): Promise<void> {
  await withDatabaseTransaction(db, async (database) => {
    const account = await getAccountWithin(database, id);
    if (!account) {
      throw new Error('The account no longer exists.');
    }
    if (account.isDeleted) {
      throw new Error('Deleted accounts cannot be restored.');
    }
    if (!account.isArchived) {
      return;
    }

    await database.runAsync(
      `UPDATE accounts
       SET is_archived = 0, archived_at = NULL, updated_at = ?
       WHERE id = ?`,
      updatedAt,
      id,
    );
  });
}
