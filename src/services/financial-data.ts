import type { SQLiteDatabase } from 'expo-sqlite';

import { withDatabaseAccess } from '@/database/access';
import { getManilaDateKey } from '@/utils/transaction-date';

export const BACKUP_PREFERENCE_KEYS = [
  'appearance',
  'hideBalances',
  'backgroundPrivacy',
  'screenCaptureProtection',
] as const;

export type BackupPreferenceKey = (typeof BACKUP_PREFERENCE_KEYS)[number];

export type BackupAccount = {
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
  /** Missing in legacy v4/v5 encrypted backups; restores as null. */
  deleted_at?: string | null;
};

export type BackupTransaction = {
  id: string;
  type: string;
  account_id: string;
  related_account_id: string | null;
  amount_centavos: number;
  occurred_at: string;
  created_at: string;
  note: string | null;
  category: string | null;
  updated_at: string | null;
  voided_at: string | null;
};

export type BackupRevision = {
  id: string;
  transaction_id: string;
  modification_type: string;
  previous_values: string;
  new_values: string;
  changed_at: string;
};

export type BackupPreference = {
  preference_key: BackupPreferenceKey;
  preference_value: string;
};

export type FinancialDataSnapshot = {
  accounts: BackupAccount[];
  transactions: BackupTransaction[];
  revisions: BackupRevision[];
  preferences: BackupPreference[];
};

type AccountRow = BackupAccount;
type TransactionRow = Omit<BackupTransaction, 'amount_centavos'> & {
  amount_centavos: string;
};
type RevisionRow = BackupRevision;
type PreferenceRow = BackupPreference;

const DROP_MUTATION_TRIGGERS = `
  DROP TRIGGER IF EXISTS transactions_are_append_only_delete;
  DROP TRIGGER IF EXISTS transactions_revisions_are_append_only_update;
  DROP TRIGGER IF EXISTS transactions_revisions_are_append_only_delete;
`;

const DROP_ARCHIVED_ACCOUNT_INSERT_GUARD = `
  DROP TRIGGER IF EXISTS transactions_active_accounts_only;
`;

const RESTORE_MUTATION_TRIGGERS = `
  CREATE TRIGGER IF NOT EXISTS transactions_are_append_only_delete
    BEFORE DELETE ON transactions
    BEGIN
      SELECT RAISE(ABORT, 'financial ledger records cannot be deleted');
    END;

  CREATE TRIGGER IF NOT EXISTS transactions_active_accounts_only
    BEFORE INSERT ON transactions
    WHEN NEW.type <> 'OPENING_BALANCE' AND (
      EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND (is_archived = 1 OR deleted_at IS NOT NULL)) OR
      EXISTS (SELECT 1 FROM accounts WHERE id = NEW.related_account_id AND (is_archived = 1 OR deleted_at IS NOT NULL))
    )
    BEGIN
      SELECT RAISE(ABORT, 'financial transactions require active accounts');
    END;

  CREATE TRIGGER IF NOT EXISTS transactions_revisions_are_append_only_update
    BEFORE UPDATE ON transaction_revisions
    BEGIN
      SELECT RAISE(ABORT, 'transaction revisions cannot be changed');
    END;

  CREATE TRIGGER IF NOT EXISTS transactions_revisions_are_append_only_delete
    BEFORE DELETE ON transaction_revisions
    BEGIN
      SELECT RAISE(ABORT, 'transaction revisions cannot be deleted');
    END;
`;

const ACCOUNT_TYPES = new Set([
  'TRADITIONAL_BANK',
  'DIGITAL_BANK',
  'E_WALLET',
  'PHYSICAL_CASH',
  'OTHER',
]);
const CATEGORIES = new Set([
  'Salary',
  'Allowance',
  'Interest',
  'Gift',
  'Refund',
  'Food',
  'Transportation',
  'Bills',
  'Shopping',
  'Entertainment',
  'Health',
  'Education',
  'Other',
]);
const ADD_CATEGORIES = new Set(['Salary', 'Allowance', 'Interest', 'Gift', 'Refund', 'Other']);
const SUBTRACT_CATEGORIES = new Set([
  'Food',
  'Transportation',
  'Bills',
  'Shopping',
  'Entertainment',
  'Health',
  'Education',
  'Other',
]);
const MAX_SAFE_CENTAVOS = BigInt(Number.MAX_SAFE_INTEGER);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}

function safeCentavos(value: string, label: string): number {
  let amount: bigint;
  try {
    amount = BigInt(value);
  } catch {
    throw new Error(`${label} contains an invalid centavo amount.`);
  }
  if (amount > MAX_SAFE_CENTAVOS || amount < -MAX_SAFE_CENTAVOS) {
    throw new RangeError(`${label} exceeds the supported integer-centavo range.`);
  }
  return Number(amount);
}

export async function readFinancialDataSnapshotWithin(
  database: SQLiteDatabase,
): Promise<FinancialDataSnapshot> {
  const accounts = await database.getAllAsync<AccountRow>(
    `SELECT id, name, account_type, classification, color, icon, is_archived,
            created_at, updated_at, archived_at, deleted_at
     FROM accounts
     ORDER BY id`,
  );
  const transactionRows = await database.getAllAsync<TransactionRow>(
    `SELECT id, type, account_id, related_account_id,
            CAST(amount_centavos AS TEXT) AS amount_centavos,
            occurred_at, created_at, note, category, updated_at, voided_at
     FROM transactions
     ORDER BY occurred_at, created_at, id`,
  );
  const revisions = await database.getAllAsync<RevisionRow>(
    `SELECT id, transaction_id, modification_type, previous_values, new_values, changed_at
     FROM transaction_revisions
     ORDER BY transaction_id, changed_at, id`,
  );
  const placeholders = BACKUP_PREFERENCE_KEYS.map(() => '?').join(', ');
  const preferences = await database.getAllAsync<PreferenceRow>(
    `SELECT preference_key, preference_value
     FROM app_preferences
     WHERE preference_key IN (${placeholders})
     ORDER BY preference_key`,
    ...BACKUP_PREFERENCE_KEYS,
  );

  return {
    accounts,
    transactions: transactionRows.map((row) => ({
      ...row,
      amount_centavos: safeCentavos(row.amount_centavos, `Transaction ${row.id}`),
    })),
    revisions,
    preferences,
  };
}

export async function readFinancialDataSnapshot(
  db: SQLiteDatabase,
): Promise<FinancialDataSnapshot> {
  return withDatabaseAccess(db, readFinancialDataSnapshotWithin);
}

export async function dropFinancialDataMutationGuards(
  database: SQLiteDatabase,
  includeArchivedAccountInsertGuard: boolean,
): Promise<void> {
  await database.execAsync(DROP_MUTATION_TRIGGERS);
  if (includeArchivedAccountInsertGuard) {
    await database.execAsync(DROP_ARCHIVED_ACCOUNT_INSERT_GUARD);
  }
}

export async function restoreFinancialDataMutationGuards(
  database: SQLiteDatabase,
): Promise<void> {
  await database.execAsync(RESTORE_MUTATION_TRIGGERS);
}

export async function clearFinancialDataWithin(
  database: SQLiteDatabase,
): Promise<void> {
  await dropFinancialDataMutationGuards(database, false);
  await database.execAsync(`
    DELETE FROM transaction_revisions;
    DELETE FROM transactions;
    DELETE FROM accounts;
  `);
  await restoreFinancialDataMutationGuards(database);
}

export async function replaceFinancialDataWithin(
  database: SQLiteDatabase,
  snapshot: FinancialDataSnapshot,
): Promise<void> {
  await dropFinancialDataMutationGuards(database, true);
  await database.execAsync(`
    DELETE FROM transaction_revisions;
    DELETE FROM transactions;
    DELETE FROM accounts;
  `);

  for (const account of snapshot.accounts) {
    await database.runAsync(
      `INSERT INTO accounts (
        id, name, account_type, classification, color, icon, is_archived,
        created_at, updated_at, archived_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      account.id,
      account.name,
      account.account_type,
      account.account_type === 'PHYSICAL_CASH' ? 'CURRENT' : account.classification,
      account.color,
      account.icon,
      account.is_archived,
      account.created_at,
      account.updated_at,
      account.archived_at,
      account.deleted_at ?? null,
    );
  }
  for (const transaction of snapshot.transactions) {
    await database.runAsync(
      `INSERT INTO transactions (
        id, type, account_id, related_account_id, amount_centavos,
        occurred_at, created_at, note, category, updated_at, voided_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      transaction.id,
      transaction.type,
      transaction.account_id,
      transaction.related_account_id,
      transaction.amount_centavos,
      transaction.occurred_at,
      transaction.created_at,
      transaction.note,
      transaction.category,
      transaction.updated_at,
      transaction.voided_at,
    );
  }
  for (const revision of snapshot.revisions) {
    await database.runAsync(
      `INSERT INTO transaction_revisions (
        id, transaction_id, modification_type, previous_values, new_values, changed_at
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      revision.id,
      revision.transaction_id,
      revision.modification_type,
      revision.previous_values,
      revision.new_values,
      revision.changed_at,
    );
  }

  for (const key of BACKUP_PREFERENCE_KEYS) {
    await database.runAsync('DELETE FROM app_preferences WHERE preference_key = ?', key);
  }
  for (const preference of snapshot.preferences) {
    await database.runAsync(
      `INSERT INTO app_preferences (preference_key, preference_value)
       VALUES (?, ?)
       ON CONFLICT(preference_key) DO UPDATE SET preference_value = excluded.preference_value`,
      preference.preference_key,
      preference.preference_value,
    );
  }
  await restoreFinancialDataMutationGuards(database);
}

function validRevisionSnapshot(
  value: unknown,
  transactionId: string,
): boolean {
  if (!isRecord(value)) {
    return false;
  }
  const isTransfer = value.type === 'TRANSFER';
  const validCategory =
    value.category === null ||
    (value.type === 'ADD' &&
      typeof value.category === 'string' &&
      ADD_CATEGORIES.has(value.category)) ||
    (value.type === 'SUBTRACT' &&
      typeof value.category === 'string' &&
      SUBTRACT_CATEGORIES.has(value.category));
  return (
    value.id === transactionId &&
    typeof value.type === 'string' &&
    value.type !== 'OPENING_BALANCE' &&
    ['ADD', 'SUBTRACT', 'TRANSFER'].includes(value.type) &&
    typeof value.accountId === 'string' &&
    isNullableString(value.accountName) &&
    isNullableString(value.relatedAccountId) &&
    isNullableString(value.relatedAccountName) &&
    (isTransfer
      ? typeof value.relatedAccountId === 'string' &&
        value.relatedAccountId !== value.accountId &&
        value.category === null
      : value.relatedAccountId === null) &&
    typeof value.amountCentavos === 'number' &&
    Number.isSafeInteger(value.amountCentavos) &&
    value.amountCentavos > 0 &&
    isIsoTimestamp(value.occurredAt) &&
    isIsoTimestamp(value.createdAt) &&
    isNullableString(value.updatedAt) &&
    (value.updatedAt === null || isIsoTimestamp(value.updatedAt)) &&
    isNullableString(value.voidedAt) &&
    (value.voidedAt === null || isIsoTimestamp(value.voidedAt)) &&
    isNullableString(value.category) &&
    validCategory &&
    isNullableString(value.note) &&
    (value.note === null || value.note.length <= 500)
  );
}

function categoryMatchesType(transaction: BackupTransaction): boolean {
  if (transaction.category === null) {
    return true;
  }
  if (transaction.type === 'ADD') {
    return ADD_CATEGORIES.has(transaction.category);
  }
  if (transaction.type === 'SUBTRACT') {
    return SUBTRACT_CATEGORIES.has(transaction.category);
  }
  return false;
}

function validatePreference(preference: BackupPreference): boolean {
  switch (preference.preference_key) {
    case 'appearance':
      return ['SYSTEM', 'LIGHT', 'DARK'].includes(preference.preference_value);
    case 'hideBalances':
    case 'backgroundPrivacy':
    case 'screenCaptureProtection':
      return preference.preference_value === 'true' || preference.preference_value === 'false';
    default:
      return false;
  }
}

function analyzeFinancialDataSnapshot(
  snapshot: FinancialDataSnapshot,
): { issues: string[]; balanceCentavos: number | null } {
  const issues: string[] = [];
  const accounts = new Map<string, BackupAccount>();
  const transactions = new Map<string, BackupTransaction>();
  const balances = new Map<string, bigint>();

  if (
    !Array.isArray(snapshot.accounts) ||
    !Array.isArray(snapshot.transactions) ||
    !Array.isArray(snapshot.revisions) ||
    !Array.isArray(snapshot.preferences)
  ) {
    return {
      issues: ['The backup is missing required financial data tables.'],
      balanceCentavos: null,
    };
  }

  for (const account of snapshot.accounts) {
    if (
      !isRecord(account) ||
      typeof account.id !== 'string' ||
      account.id.length < 1 ||
      account.id.length > 200 ||
      typeof account.name !== 'string' ||
      account.name.trim().length < 1 ||
      account.name.length > 80 ||
      !ACCOUNT_TYPES.has(account.account_type) ||
      !['CURRENT', 'SAVINGS'].includes(account.classification) ||
      typeof account.color !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(account.color) ||
      ![null, 'wallet', 'bank', 'cash', 'card'].includes(account.icon) ||
      ![0, 1].includes(account.is_archived) ||
      !isIsoTimestamp(account.created_at) ||
      !isIsoTimestamp(account.updated_at) ||
      !isNullableString(account.archived_at) ||
      (account.archived_at !== null && !isIsoTimestamp(account.archived_at)) ||
      (account.deleted_at !== undefined && !isNullableString(account.deleted_at)) ||
      (account.deleted_at != null && !isIsoTimestamp(account.deleted_at)) ||
      (account.is_archived === 0 && account.archived_at !== null) ||
      (account.is_archived === 1 && account.archived_at === null) ||
      new Date(account.updated_at).getTime() < new Date(account.created_at).getTime() ||
      (account.archived_at !== null &&
        new Date(account.archived_at).getTime() < new Date(account.created_at).getTime())
    ) {
      issues.push('An account has invalid or unsupported saved fields.');
      continue;
    }
    if (accounts.has(account.id)) {
      issues.push('The backup contains duplicate account identifiers.');
    } else {
      accounts.set(account.id, account);
      balances.set(account.id, 0n);
    }
  }

  const seenOpenings = new Set<string>();
  const events = snapshot.transactions
    .filter(
      (transaction) =>
        isRecord(transaction) &&
        typeof transaction.occurred_at === 'string' &&
        typeof transaction.created_at === 'string' &&
        typeof transaction.id === 'string' &&
        typeof transaction.type === 'string',
    )
    .slice()
    .sort((left, right) => {
      const occurredOrder = left.occurred_at.localeCompare(right.occurred_at);
      if (occurredOrder !== 0) {
        return occurredOrder;
      }
      const openingOrder =
        Number(right.type === 'OPENING_BALANCE') - Number(left.type === 'OPENING_BALANCE');
      if (openingOrder !== 0) {
        return openingOrder;
      }
      const createdOrder = left.created_at.localeCompare(right.created_at);
      return createdOrder || left.id.localeCompare(right.id);
    });
  if (events.length !== snapshot.transactions.length) {
    issues.push('A transaction has invalid or unsupported saved fields.');
  }

  for (const transaction of events) {
    if (
      typeof transaction.id !== 'string' ||
      transaction.id.length < 1 ||
      transaction.id.length > 200 ||
      !['OPENING_BALANCE', 'ADD', 'SUBTRACT', 'TRANSFER'].includes(transaction.type) ||
      typeof transaction.account_id !== 'string' ||
      !accounts.has(transaction.account_id) ||
      !isNullableString(transaction.related_account_id) ||
      !Number.isSafeInteger(transaction.amount_centavos) ||
      transaction.amount_centavos < 0 ||
      (transaction.type !== 'OPENING_BALANCE' && transaction.amount_centavos === 0) ||
      !isIsoTimestamp(transaction.occurred_at) ||
      !isIsoTimestamp(transaction.created_at) ||
      !isNullableString(transaction.note) ||
      (transaction.note !== null && transaction.note.length > 500) ||
      !isNullableString(transaction.category) ||
      (transaction.category !== null && !CATEGORIES.has(transaction.category)) ||
      !isNullableString(transaction.updated_at) ||
      (transaction.updated_at !== null && !isIsoTimestamp(transaction.updated_at)) ||
      !isNullableString(transaction.voided_at) ||
      (transaction.voided_at !== null && !isIsoTimestamp(transaction.voided_at))
    ) {
      issues.push('A transaction has invalid or unsupported saved fields.');
      continue;
    }
    if (transactions.has(transaction.id)) {
      issues.push('The backup contains duplicate transaction identifiers.');
      continue;
    }
    transactions.set(transaction.id, transaction);

    const source = accounts.get(transaction.account_id);
    const destination =
      transaction.related_account_id === null
        ? null
        : accounts.get(transaction.related_account_id);
    if (
      !source ||
      (transaction.related_account_id !== null && !destination) ||
      (transaction.type === 'TRANSFER' &&
        (!destination || destination.id === source.id || transaction.category !== null)) ||
      (transaction.type !== 'TRANSFER' && transaction.related_account_id !== null) ||
      (transaction.type === 'OPENING_BALANCE' &&
        (transaction.related_account_id !== null ||
          transaction.category !== null ||
          transaction.note !== null ||
          transaction.updated_at !== null ||
          transaction.voided_at !== null)) ||
      (transaction.type !== 'OPENING_BALANCE' && !categoryMatchesType(transaction))
    ) {
      issues.push('A transaction has invalid account relationships or category data.');
      continue;
    }
    try {
      if (
        getManilaDateKey(transaction.occurred_at) < getManilaDateKey(source.created_at) ||
        (destination &&
          getManilaDateKey(transaction.occurred_at) < getManilaDateKey(destination.created_at))
      ) {
        issues.push('A transaction is dated before one of its accounts was opened.');
      }
    } catch {
      issues.push('A transaction has an invalid date for its account history.');
    }

    if (transaction.type === 'OPENING_BALANCE') {
      if (seenOpenings.has(source.id)) {
        issues.push('An account has more than one opening balance.');
      }
      seenOpenings.add(source.id);
    }

    for (const archivedAccountId of [source.id, destination?.id]) {
      if (!archivedAccountId) {
        continue;
      }
      const archivedAccount = accounts.get(archivedAccountId);
      if (
        archivedAccount?.archived_at &&
        (transaction.created_at > archivedAccount.archived_at ||
          (transaction.updated_at !== null &&
            transaction.updated_at > archivedAccount.archived_at))
      ) {
        issues.push('A transaction was changed after its account was archived.');
      }
    }

    if (transaction.voided_at !== null) {
      continue;
    }
    const amount = BigInt(transaction.amount_centavos);
    const sourceDelta =
      transaction.type === 'OPENING_BALANCE' || transaction.type === 'ADD'
        ? amount
        : -amount;
    const sourceBalance = (balances.get(source.id) ?? 0n) + sourceDelta;
    if (sourceBalance < 0n) {
      issues.push('An account history would produce a negative balance.');
    }
    if (sourceBalance > MAX_SAFE_CENTAVOS) {
      issues.push('An account balance exceeds the supported integer-centavo range.');
    }
    balances.set(source.id, sourceBalance);
    if (transaction.type === 'TRANSFER' && destination) {
      const destinationBalance = (balances.get(destination.id) ?? 0n) + amount;
      if (destinationBalance > MAX_SAFE_CENTAVOS) {
        issues.push('An account balance exceeds the supported integer-centavo range.');
      }
      balances.set(destination.id, destinationBalance);
    }
  }

  for (const account of accounts.values()) {
    if (!seenOpenings.has(account.id)) {
      issues.push('An account is missing its opening balance record.');
    }
    const amount = balances.get(account.id) ?? 0n;
    if (amount < 0n) {
      issues.push('An account history would produce a negative balance.');
    }
    if (amount > MAX_SAFE_CENTAVOS) {
      issues.push('An account balance exceeds the supported integer-centavo range.');
    }
    if (account.is_archived === 1 && amount !== 0n) {
      issues.push('An archived account has a non-zero balance.');
    }
  }

  let overall = 0n;
  for (const account of accounts.values()) {
    if (account.is_archived === 0 && account.deleted_at == null) {
      overall += balances.get(account.id) ?? 0n;
    }
  }
  if (overall > MAX_SAFE_CENTAVOS) {
    issues.push('The overall balance exceeds the supported integer-centavo range.');
  }

  const revisionIds = new Set<string>();
  for (const revision of snapshot.revisions) {
    if (
      !isRecord(revision) ||
      typeof revision.id !== 'string' ||
      revision.id.length < 1 ||
      revision.id.length > 200 ||
      revisionIds.has(revision.id) ||
      !transactions.has(revision.transaction_id) ||
      !['EDIT', 'DELETE'].includes(revision.modification_type) ||
      !isIsoTimestamp(revision.changed_at) ||
      typeof revision.previous_values !== 'string' ||
      typeof revision.new_values !== 'string'
    ) {
      issues.push('A transaction revision has invalid or unsupported saved fields.');
      continue;
    }
    revisionIds.add(revision.id);
    let previous: unknown;
    let next: unknown;
    try {
      previous = JSON.parse(revision.previous_values);
      next = JSON.parse(revision.new_values);
    } catch {
      issues.push('A transaction revision contains unreadable saved values.');
      continue;
    }
    if (
      !validRevisionSnapshot(previous, revision.transaction_id) ||
      !validRevisionSnapshot(next, revision.transaction_id) ||
      (revision.modification_type === 'DELETE' &&
        (!isRecord(next) || next.voidedAt === null))
    ) {
      issues.push('A transaction revision contains inconsistent saved values.');
    }
  }

  const preferenceKeys = new Set<string>();
  for (const preference of snapshot.preferences) {
    if (
      !isRecord(preference) ||
      typeof preference.preference_key !== 'string' ||
      typeof preference.preference_value !== 'string' ||
      preferenceKeys.has(preference.preference_key) ||
      !BACKUP_PREFERENCE_KEYS.includes(
        preference.preference_key as BackupPreferenceKey,
      ) ||
      !validatePreference(preference)
    ) {
      issues.push('A saved application preference is invalid or unsupported.');
    } else {
      preferenceKeys.add(preference.preference_key);
    }
  }

  return {
    issues: [...new Set(issues)],
    balanceCentavos:
      overall <= MAX_SAFE_CENTAVOS && overall >= 0n ? Number(overall) : null,
  };
}

export function validateFinancialDataSnapshot(
  snapshot: FinancialDataSnapshot,
): string[] {
  return analyzeFinancialDataSnapshot(snapshot).issues;
}

export function inspectFinancialDataSnapshot(
  snapshot: FinancialDataSnapshot,
): { issues: string[]; balanceCentavos: number | null } {
  return analyzeFinancialDataSnapshot(snapshot);
}

export function getFinancialDataCounts(snapshot: FinancialDataSnapshot) {
  return {
    accounts: snapshot.accounts.length,
    transactions: snapshot.transactions.length,
    voidedTransactions: snapshot.transactions.filter(
      (transaction) => transaction.voided_at !== null,
    ).length,
    revisions: snapshot.revisions.length,
  };
}

export function makeFinancialDataPreview(
  snapshot: FinancialDataSnapshot,
  createdAt: string,
) {
  return {
    createdAt,
    ...getFinancialDataCounts(snapshot),
  };
}
