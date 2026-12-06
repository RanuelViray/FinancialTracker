import type { SQLiteDatabase } from 'expo-sqlite';

import { withDatabaseAccess, withDatabaseTransaction } from '@/database/access';
import { getAccountsWithin } from '@/repositories/account-repository';
import { calculateFinancialSummary } from '@/services/financial-calculations';
import {
  ADD_CATEGORIES,
  SUBTRACT_CATEGORIES,
  type FinancialTransaction,
  type FinancialTransactionType,
  type LedgerTransactionType,
  type MonthlyFinancialSummary,
  type TransactionCategory,
  type TransactionHistoryFilters,
  type TransactionHistoryPage,
  type TransactionHistoryRecord,
  type TransactionRevision,
} from '@/types/finance';
import { getManilaDateKey } from '@/utils/transaction-date';

export type PersistedFinancialTransaction = {
  id: string;
  type: FinancialTransactionType;
  accountId: string;
  relatedAccountId: string | null;
  amountCentavos: number;
  occurredAt: string;
  createdAt: string;
  category: TransactionCategory | null;
  note: string | null;
};

type AccountStateRow = {
  id: string;
  name: string;
  created_at: string;
  is_archived: number;
};

type BalanceBoundsRow = {
  minimum_centavos: string | null;
  maximum_centavos: string | null;
};

type TransactionRow = {
  id: string;
  type: string;
  account_id: string;
  account_name: string;
  related_account_id: string | null;
  related_account_name: string | null;
  amount_centavos: string;
  occurred_at: string;
  created_at: string;
  category: string | null;
  note: string | null;
};

type HistoryTransactionRow = {
  id: string;
  type: string;
  account_id: string;
  account_name: string | null;
  related_account_id: string | null;
  related_account_name: string | null;
  amount_centavos: string;
  occurred_at: string;
  created_at: string;
  updated_at: string | null;
  voided_at: string | null;
  category: string | null;
  note: string | null;
};

type RevisionRow = {
  id: string;
  transaction_id: string;
  modification_type: string;
  previous_values: string;
  new_values: string;
  changed_at: string;
};

type MonthlySummaryRow = {
  opening_balance_centavos: string | null;
  money_added_centavos: string | null;
  money_deducted_centavos: string | null;
  initial_balances_centavos: string | null;
  internal_transfers_centavos: string | null;
  closing_balance_centavos: string | null;
};

export type PersistedTransactionUpdate = {
  type: FinancialTransactionType;
  accountId: string;
  relatedAccountId: string | null;
  amountCentavos: number;
  occurredAt: string;
  category: TransactionCategory | null;
  note: string | null;
  updatedAt: string;
  revisionId: string;
};

type PersistedFinancialFields = Pick<
  PersistedFinancialTransaction,
  | 'type'
  | 'accountId'
  | 'relatedAccountId'
  | 'amountCentavos'
  | 'occurredAt'
  | 'category'
  | 'note'
>;

function isTransactionCategory(value: string): value is TransactionCategory {
  return [...ADD_CATEGORIES, ...SUBTRACT_CATEGORIES].includes(
    value as (typeof ADD_CATEGORIES)[number] | (typeof SUBTRACT_CATEGORIES)[number],
  );
}

function isFinancialTransactionType(value: string): value is FinancialTransactionType {
  return value === 'ADD' || value === 'SUBTRACT' || value === 'TRANSFER';
}

function isLedgerTransactionType(value: string): value is LedgerTransactionType {
  return value === 'OPENING_BALANCE' || isFinancialTransactionType(value);
}

function isCategoryForType(
  type: FinancialTransactionType,
  category: TransactionCategory | null,
): boolean {
  if (category === null) {
    return true;
  }
  if (type === 'ADD') {
    return (ADD_CATEGORIES as readonly string[]).includes(category);
  }
  if (type === 'SUBTRACT') {
    return (SUBTRACT_CATEGORIES as readonly string[]).includes(category);
  }
  return false;
}

function parseIsoDate(value: string, label: string): Date {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString() !== value) {
    throw new Error(`${label} must be a valid UTC ISO timestamp.`);
  }
  return parsed;
}

function assertNotBeforeAccountOpening(occurredAt: Date, account: AccountStateRow): void {
  const openedAt = new Date(account.created_at);
  if (!Number.isFinite(openedAt.getTime())) {
    throw new Error(`Account ${account.id} has an invalid opening date.`);
  }
  if (getManilaDateKey(occurredAt) < getManilaDateKey(openedAt)) {
    throw new Error(`Transactions cannot be dated before ${account.name} was opened.`);
  }
}

function validateFinancialFields(transaction: PersistedFinancialFields): Date {
  if (!transaction.accountId.trim()) {
    throw new Error('A source or associated account is required.');
  }
  const occurredAt = parseIsoDate(transaction.occurredAt, 'Transaction date');
  if (occurredAt.getTime() > Date.now()) {
    throw new Error('Future-dated transactions are not allowed.');
  }
  if (
    !Number.isSafeInteger(transaction.amountCentavos) ||
    transaction.amountCentavos <= 0
  ) {
    throw new Error('Enter an amount greater than zero within the supported range.');
  }
  if (transaction.type === 'TRANSFER') {
    if (!transaction.relatedAccountId || transaction.relatedAccountId === transaction.accountId) {
      throw new Error('Choose two different accounts for this transfer.');
    }
    if (transaction.category !== null) {
      throw new Error('Transfers do not use an income or expense category.');
    }
  } else if (transaction.relatedAccountId !== null) {
    throw new Error('Only transfers can have a destination account.');
  }
  if (!isCategoryForType(transaction.type, transaction.category)) {
    throw new Error('Choose a category valid for this transaction.');
  }
  if ((transaction.note?.length ?? 0) > 500) {
    throw new Error('Notes must be 500 characters or fewer.');
  }
  return occurredAt;
}

async function getAccountState(
  db: SQLiteDatabase,
  accountId: string,
): Promise<AccountStateRow> {
  const account = await db.getFirstAsync<AccountStateRow>(
    'SELECT id, name, created_at, is_archived FROM accounts WHERE id = ?',
    accountId,
  );
  if (!account) {
    throw new Error('The selected account no longer exists.');
  }
  if (account.is_archived === 1) {
    throw new Error('Archived accounts cannot be used for financial transactions.');
  }
  return account;
}

async function assertHistoricalBalancesRemainValid(
  db: SQLiteDatabase,
  accountId: string,
): Promise<void> {
  const row = await db.getFirstAsync<BalanceBoundsRow>(
    `WITH account_events AS (
       SELECT
         occurred_at,
         created_at,
         id,
         type,
         CASE
           WHEN type IN ('OPENING_BALANCE', 'ADD') AND account_id = ?
             THEN amount_centavos
           WHEN type IN ('SUBTRACT', 'TRANSFER') AND account_id = ?
             THEN -amount_centavos
           WHEN type = 'TRANSFER' AND related_account_id = ?
             THEN amount_centavos
           ELSE 0
         END AS change_centavos
       FROM transactions
       WHERE (account_id = ? OR related_account_id = ?)
         AND voided_at IS NULL
     ),
     running_balances AS (
       SELECT SUM(change_centavos) OVER (
         ORDER BY
           occurred_at,
           CASE WHEN type = 'OPENING_BALANCE' THEN 0 ELSE 1 END,
           created_at,
           id
         ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
       ) AS balance_centavos
       FROM account_events
     )
     SELECT
       CAST(MIN(balance_centavos) AS TEXT) AS minimum_centavos,
       CAST(MAX(balance_centavos) AS TEXT) AS maximum_centavos
     FROM running_balances`,
    accountId,
    accountId,
    accountId,
    accountId,
    accountId,
  );

  if (!row?.minimum_centavos || !row.maximum_centavos) {
    throw new Error('The account ledger could not be verified.');
  }

  const minimum = BigInt(row.minimum_centavos);
  const maximum = BigInt(row.maximum_centavos);
  if (minimum < 0n) {
    throw new Error(
      'Insufficient available balance. This transaction would make the account balance negative.',
    );
  }
  if (maximum > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('This transaction exceeds the supported account balance range.');
  }
}

export async function recordFinancialTransaction(
  db: SQLiteDatabase,
  transaction: PersistedFinancialTransaction,
): Promise<void> {
  if (!transaction.id.trim()) {
    throw new Error('A unique transaction identifier is required.');
  }
  const occurredAt = validateFinancialFields(transaction);
  parseIsoDate(transaction.createdAt, 'Creation timestamp');

  await withDatabaseTransaction(db, async (database) => {
    if (occurredAt.getTime() > Date.now()) {
      throw new Error('Future-dated transactions are not allowed.');
    }
    const accounts = new Map<string, AccountStateRow>();
    accounts.set(transaction.accountId, await getAccountState(database, transaction.accountId));
    if (transaction.relatedAccountId) {
      accounts.set(
        transaction.relatedAccountId,
        await getAccountState(database, transaction.relatedAccountId),
      );
    }
    for (const account of accounts.values()) {
      assertNotBeforeAccountOpening(occurredAt, account);
    }

    const summaryBefore = calculateFinancialSummary(await getAccountsWithin(database));
    if (
      transaction.type === 'ADD' &&
      !Number.isSafeInteger(summaryBefore.overallCentavos + transaction.amountCentavos)
    ) {
      throw new RangeError('This addition exceeds the supported overall balance range.');
    }

    await database.runAsync(
      `INSERT INTO transactions (
        id, type, account_id, related_account_id, amount_centavos,
        occurred_at, created_at, note, category
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      transaction.id,
      transaction.type,
      transaction.accountId,
      transaction.relatedAccountId,
      transaction.amountCentavos,
      transaction.occurredAt,
      transaction.createdAt,
      transaction.note,
      transaction.category,
    );

    for (const accountId of accounts.keys()) {
      await assertHistoricalBalancesRemainValid(database, accountId);
    }

    const summaryAfter = calculateFinancialSummary(await getAccountsWithin(database));
    const expectedOverall =
      transaction.type === 'ADD'
        ? summaryBefore.overallCentavos + transaction.amountCentavos
        : transaction.type === 'SUBTRACT'
          ? summaryBefore.overallCentavos - transaction.amountCentavos
          : summaryBefore.overallCentavos;
    if (summaryAfter.overallCentavos !== expectedOverall) {
      throw new Error('Financial ledger invariant failed: overall balance changed unexpectedly.');
    }
  });
}

function mapTransaction(row: TransactionRow): FinancialTransaction {
  if (!isFinancialTransactionType(row.type)) {
    throw new Error(`Transaction ${row.id} has an unsupported type.`);
  }
  if (row.category !== null && !isTransactionCategory(row.category)) {
    throw new Error(`Transaction ${row.id} has an unsupported category.`);
  }

  const amountCentavos = Number(row.amount_centavos);
  if (!Number.isSafeInteger(amountCentavos) || amountCentavos <= 0) {
    throw new RangeError(`Transaction ${row.id} has an invalid amount.`);
  }

  return {
    id: row.id,
    type: row.type,
    accountId: row.account_id,
    accountName: row.account_name,
    relatedAccountId: row.related_account_id,
    relatedAccountName: row.related_account_name,
    amountCentavos,
    occurredAt: row.occurred_at,
    createdAt: row.created_at,
    category: row.category,
    note: row.note,
  };
}

export async function getRecentTransactions(
  db: SQLiteDatabase,
  limit = 5,
): Promise<FinancialTransaction[]> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new RangeError('Recent transaction limit must be between 1 and 50.');
  }

  return withDatabaseAccess(db, async (database) => {
    const rows = await database.getAllAsync<TransactionRow>(
      `SELECT
         t.id,
         t.type,
         t.account_id,
         source.name AS account_name,
         t.related_account_id,
         destination.name AS related_account_name,
         CAST(t.amount_centavos AS TEXT) AS amount_centavos,
         t.occurred_at,
         t.created_at,
         t.category,
         t.note
       FROM transactions t
       JOIN accounts source ON source.id = t.account_id
       LEFT JOIN accounts destination ON destination.id = t.related_account_id
       WHERE t.type <> 'OPENING_BALANCE'
         AND t.voided_at IS NULL
       ORDER BY t.occurred_at DESC, t.created_at DESC, t.id DESC
       LIMIT ?`,
      limit,
    );
    return rows.map(mapTransaction);
  });
}

const HISTORY_SELECT = `
  SELECT
    t.id,
    t.type,
    t.account_id,
    source.name AS account_name,
    t.related_account_id,
    destination.name AS related_account_name,
    CAST(t.amount_centavos AS TEXT) AS amount_centavos,
    t.occurred_at,
    t.created_at,
    t.updated_at,
    t.voided_at,
    t.category,
    t.note
  FROM transactions t
  LEFT JOIN accounts source ON source.id = t.account_id
  LEFT JOIN accounts destination ON destination.id = t.related_account_id
`;

function mapHistoryRecord(row: HistoryTransactionRow): TransactionHistoryRecord {
  if (!isLedgerTransactionType(row.type)) {
    throw new Error(`Transaction ${row.id} has an unsupported type.`);
  }
  if (row.category !== null && !isTransactionCategory(row.category)) {
    throw new Error(`Transaction ${row.id} has an unsupported category.`);
  }
  if (
    row.type === 'OPENING_BALANCE' &&
    row.category !== null
  ) {
    throw new Error(`Opening balance ${row.id} cannot have a category.`);
  }
  if (
    row.category !== null &&
    row.type !== 'OPENING_BALANCE' &&
    !isCategoryForType(row.type, row.category)
  ) {
    throw new Error(`Transaction ${row.id} has a category that does not match its type.`);
  }

  const amountCentavos = Number(row.amount_centavos);
  if (
    !Number.isSafeInteger(amountCentavos) ||
    amountCentavos < 0 ||
    (row.type !== 'OPENING_BALANCE' && amountCentavos === 0)
  ) {
    throw new RangeError(`Transaction ${row.id} has an invalid amount.`);
  }
  parseIsoDate(row.occurred_at, 'Transaction date');
  parseIsoDate(row.created_at, 'Creation timestamp');
  if (row.updated_at !== null) {
    parseIsoDate(row.updated_at, 'Modification timestamp');
  }
  if (row.voided_at !== null) {
    parseIsoDate(row.voided_at, 'Deletion timestamp');
  }

  return {
    id: row.id,
    type: row.type,
    accountId: row.account_id,
    accountName: row.account_name,
    relatedAccountId: row.related_account_id,
    relatedAccountName: row.related_account_name,
    amountCentavos,
    occurredAt: row.occurred_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    voidedAt: row.voided_at,
    category: row.category,
    note: row.note,
  };
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function parseRevisionSnapshot(value: string, revisionId: string): TransactionHistoryRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`Transaction revision ${revisionId} contains invalid saved values.`);
  }
  if (parsed === null || typeof parsed !== 'object') {
    throw new Error(`Transaction revision ${revisionId} contains invalid saved values.`);
  }
  const row = parsed as Record<string, unknown>;
  if (
    typeof row.id !== 'string' ||
    typeof row.type !== 'string' ||
    !isLedgerTransactionType(row.type) ||
    typeof row.accountId !== 'string' ||
    !isNullableString(row.accountName) ||
    !isNullableString(row.relatedAccountId) ||
    !isNullableString(row.relatedAccountName) ||
    typeof row.amountCentavos !== 'number' ||
    !Number.isSafeInteger(row.amountCentavos) ||
    row.amountCentavos < 0 ||
    typeof row.occurredAt !== 'string' ||
    typeof row.createdAt !== 'string' ||
    !isNullableString(row.updatedAt) ||
    !isNullableString(row.voidedAt) ||
    !isNullableString(row.category) ||
    (row.category !== null && !isTransactionCategory(row.category)) ||
    !isNullableString(row.note)
  ) {
    throw new Error(`Transaction revision ${revisionId} contains invalid saved values.`);
  }

  return {
    id: row.id,
    type: row.type,
    accountId: row.accountId,
    accountName: row.accountName,
    relatedAccountId: row.relatedAccountId,
    relatedAccountName: row.relatedAccountName,
    amountCentavos: row.amountCentavos,
    occurredAt: row.occurredAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    voidedAt: row.voidedAt,
    category: row.category,
    note: row.note,
  };
}

function mapRevision(row: RevisionRow): TransactionRevision {
  if (row.modification_type !== 'EDIT' && row.modification_type !== 'DELETE') {
    throw new Error(`Transaction revision ${row.id} has an unsupported modification type.`);
  }
  parseIsoDate(row.changed_at, 'Modification timestamp');
  return {
    id: row.id,
    transactionId: row.transaction_id,
    modificationType: row.modification_type,
    previousValues: parseRevisionSnapshot(row.previous_values, row.id),
    newValues: parseRevisionSnapshot(row.new_values, row.id),
    changedAt: row.changed_at,
  };
}

function toSafeCentavos(value: string | null, label: string): number {
  const amount = BigInt(value ?? '0');
  if (
    amount > BigInt(Number.MAX_SAFE_INTEGER) ||
    amount < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw new RangeError(`${label} exceeds the supported integer-centavo range.`);
  }
  return Number(amount);
}

function assertReportingRange(startInclusive: string, endExclusive: string): void {
  const start = parseIsoDate(startInclusive, 'Reporting period start');
  const end = parseIsoDate(endExclusive, 'Reporting period end');
  if (start.getTime() >= end.getTime()) {
    throw new RangeError('The reporting period end must be after its start.');
  }
}

export async function getMonthlyFinancialSummary(
  db: SQLiteDatabase,
  startInclusive: string,
  endExclusive: string,
): Promise<MonthlyFinancialSummary> {
  assertReportingRange(startInclusive, endExclusive);

  return withDatabaseAccess(db, async (database) => {
    const row = await database.getFirstAsync<MonthlySummaryRow>(
      `SELECT
         CAST(COALESCE(SUM(
           CASE WHEN occurred_at < ? THEN
             CASE
               WHEN type IN ('OPENING_BALANCE', 'ADD') THEN amount_centavos
               WHEN type = 'SUBTRACT' THEN -amount_centavos
               ELSE 0
             END
           ELSE 0 END
         ), 0) AS TEXT) AS opening_balance_centavos,
         CAST(COALESCE(SUM(
           CASE WHEN type = 'ADD'
             AND occurred_at >= ? AND occurred_at < ?
             THEN amount_centavos ELSE 0 END
         ), 0) AS TEXT) AS money_added_centavos,
         CAST(COALESCE(SUM(
           CASE WHEN type = 'SUBTRACT'
             AND occurred_at >= ? AND occurred_at < ?
             THEN amount_centavos ELSE 0 END
         ), 0) AS TEXT) AS money_deducted_centavos,
         CAST(COALESCE(SUM(
           CASE WHEN type = 'OPENING_BALANCE'
             AND occurred_at >= ? AND occurred_at < ?
             THEN amount_centavos ELSE 0 END
         ), 0) AS TEXT) AS initial_balances_centavos,
         CAST(COALESCE(SUM(
           CASE WHEN type = 'TRANSFER'
             AND occurred_at >= ? AND occurred_at < ?
             THEN amount_centavos ELSE 0 END
         ), 0) AS TEXT) AS internal_transfers_centavos,
         CAST(COALESCE(SUM(
           CASE
             WHEN type IN ('OPENING_BALANCE', 'ADD') THEN amount_centavos
             WHEN type = 'SUBTRACT' THEN -amount_centavos
             ELSE 0
           END
         ), 0) AS TEXT) AS closing_balance_centavos
       FROM transactions
       WHERE voided_at IS NULL AND occurred_at < ?`,
      startInclusive,
      startInclusive,
      endExclusive,
      startInclusive,
      endExclusive,
      startInclusive,
      endExclusive,
      startInclusive,
      endExclusive,
      endExclusive,
    );

    if (!row) {
      throw new Error('The monthly financial summary could not be calculated.');
    }

    const openingBalanceCentavos = toSafeCentavos(
      row.opening_balance_centavos,
      'Monthly opening balance',
    );
    const moneyAddedCentavos = toSafeCentavos(row.money_added_centavos, 'Monthly additions');
    const moneyDeductedCentavos = toSafeCentavos(
      row.money_deducted_centavos,
      'Monthly deductions',
    );
    const initialBalancesIntroducedCentavos = toSafeCentavos(
      row.initial_balances_centavos,
      'Initial balances introduced',
    );
    const internalTransfersCentavos = toSafeCentavos(
      row.internal_transfers_centavos,
      'Internal transfers',
    );
    const closingBalanceCentavos = toSafeCentavos(
      row.closing_balance_centavos,
      'Monthly closing balance',
    );
    const netMovement = BigInt(moneyAddedCentavos) - BigInt(moneyDeductedCentavos);
    const calculatedClosing =
      BigInt(openingBalanceCentavos) +
      netMovement +
      BigInt(initialBalancesIntroducedCentavos);
    if (
      calculatedClosing !== BigInt(closingBalanceCentavos) ||
      calculatedClosing > BigInt(Number.MAX_SAFE_INTEGER) ||
      calculatedClosing < BigInt(Number.MIN_SAFE_INTEGER)
    ) {
      throw new Error('Monthly financial summary invariant failed.');
    }

    return {
      openingBalanceCentavos,
      moneyAddedCentavos,
      moneyDeductedCentavos,
      initialBalancesIntroducedCentavos,
      internalTransfersCentavos,
      netMovementCentavos: Number(netMovement),
      closingBalanceCentavos,
    };
  });
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

async function fetchTransactionPage(
  database: SQLiteDatabase,
  where: string[],
  parameters: (string | number | null)[],
  limit: number,
  offset: number,
): Promise<TransactionHistoryPage> {
  const rows = await database.getAllAsync<HistoryTransactionRow>(
    `${HISTORY_SELECT}
     WHERE ${where.join(' AND ')}
     ORDER BY t.occurred_at DESC, t.created_at DESC, t.id DESC
     LIMIT ? OFFSET ?`,
    ...parameters,
    limit + 1,
    offset,
  );
  const hasMore = rows.length > limit;
  return {
    items: rows.slice(0, limit).map(mapHistoryRecord),
    hasMore,
  };
}

function validatePageRange(limit: number, offset: number): void {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('Transaction page size must be between 1 and 100.');
  }
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 10_000_000) {
    throw new RangeError('Transaction page offset is outside the supported range.');
  }
}

export async function getTransactionHistoryPage(
  db: SQLiteDatabase,
  filters: TransactionHistoryFilters,
): Promise<TransactionHistoryPage> {
  assertReportingRange(filters.startInclusive, filters.endExclusive);
  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  validatePageRange(limit, offset);

  const type = filters.type ?? 'ALL';
  if (type !== 'ALL' && !isLedgerTransactionType(type)) {
    throw new Error('Choose a supported transaction type filter.');
  }
  const category = filters.category ?? null;
  if (category !== null && !isTransactionCategory(category)) {
    throw new Error('Choose a supported transaction category filter.');
  }
  const search = filters.search?.trim() ?? '';
  if (search.length > 200) {
    throw new RangeError('Transaction search must be 200 characters or fewer.');
  }

  const where = ['t.occurred_at >= ?', 't.occurred_at < ?'];
  const parameters: (string | number | null)[] = [
    filters.startInclusive,
    filters.endExclusive,
  ];
  if (!filters.includeVoided) {
    where.push('t.voided_at IS NULL');
  }
  if (type !== 'ALL') {
    where.push('t.type = ?');
    parameters.push(type);
  }
  if (filters.accountId) {
    where.push('(t.account_id = ? OR t.related_account_id = ?)');
    parameters.push(filters.accountId, filters.accountId);
  }
  if (category) {
    where.push('t.category = ?');
    parameters.push(category);
  }
  if (search) {
    const pattern = `%${escapeLikePattern(search.toLocaleLowerCase('en-PH'))}%`;
    where.push(`(
      LOWER(t.id) LIKE ? ESCAPE '\\'
      OR LOWER(REPLACE(t.type, '_', ' ')) LIKE ? ESCAPE '\\'
      OR LOWER(COALESCE(source.name, '')) LIKE ? ESCAPE '\\'
      OR LOWER(COALESCE(destination.name, '')) LIKE ? ESCAPE '\\'
      OR LOWER(COALESCE(t.category, '')) LIKE ? ESCAPE '\\'
      OR LOWER(COALESCE(t.note, '')) LIKE ? ESCAPE '\\'
    )`);
    parameters.push(pattern, pattern, pattern, pattern, pattern, pattern);
  }

  return withDatabaseAccess(db, (database) =>
    fetchTransactionPage(database, where, parameters, limit, offset),
  );
}

export async function getAccountTransactionHistoryPage(
  db: SQLiteDatabase,
  accountId: string,
  limit = 10,
  offset = 0,
): Promise<TransactionHistoryPage> {
  if (!accountId.trim()) {
    throw new Error('A valid account identifier is required.');
  }
  validatePageRange(limit, offset);
  return withDatabaseAccess(db, (database) =>
    fetchTransactionPage(
      database,
      ['(t.account_id = ? OR t.related_account_id = ?)', 't.voided_at IS NULL'],
      [accountId, accountId],
      limit,
      offset,
    ),
  );
}

export async function getTransactionById(
  db: SQLiteDatabase,
  transactionId: string,
): Promise<TransactionHistoryRecord | null> {
  if (!transactionId.trim()) {
    throw new Error('A valid transaction identifier is required.');
  }
  return withDatabaseAccess(db, async (database) => {
    const row = await database.getFirstAsync<HistoryTransactionRow>(
      `${HISTORY_SELECT} WHERE t.id = ?`,
      transactionId,
    );
    return row ? mapHistoryRecord(row) : null;
  });
}

export async function getTransactionRevisions(
  db: SQLiteDatabase,
  transactionId: string,
): Promise<TransactionRevision[]> {
  if (!transactionId.trim()) {
    throw new Error('A valid transaction identifier is required.');
  }
  return withDatabaseAccess(db, async (database) => {
    const rows = await database.getAllAsync<RevisionRow>(
      `SELECT id, transaction_id, modification_type, previous_values, new_values, changed_at
       FROM transaction_revisions
       WHERE transaction_id = ?
       ORDER BY changed_at DESC, id DESC`,
      transactionId,
    );
    return rows.map(mapRevision);
  });
}

async function getTransactionWithin(
  database: SQLiteDatabase,
  transactionId: string,
): Promise<TransactionHistoryRecord | null> {
  const row = await database.getFirstAsync<HistoryTransactionRow>(
    `${HISTORY_SELECT} WHERE t.id = ?`,
    transactionId,
  );
  return row ? mapHistoryRecord(row) : null;
}

function transactionEffect(transaction: Pick<TransactionHistoryRecord, 'type' | 'amountCentavos'>) {
  if (transaction.type === 'ADD') {
    return BigInt(transaction.amountCentavos);
  }
  if (transaction.type === 'SUBTRACT') {
    return -BigInt(transaction.amountCentavos);
  }
  return 0n;
}

function assertOverallBalanceTransition(
  beforeCentavos: number,
  afterCentavos: number,
  expectedDelta: bigint,
): void {
  const expected = BigInt(beforeCentavos) + expectedDelta;
  if (
    expected < 0n ||
    expected > BigInt(Number.MAX_SAFE_INTEGER) ||
    BigInt(afterCentavos) !== expected
  ) {
    throw new Error('Financial ledger invariant failed: overall balance changed unexpectedly.');
  }
}

async function getAffectedAccountStates(
  database: SQLiteDatabase,
  accountIds: Set<string>,
): Promise<Map<string, AccountStateRow>> {
  const states = new Map<string, AccountStateRow>();
  for (const accountId of accountIds) {
    states.set(accountId, await getAccountState(database, accountId));
  }
  return states;
}

function transactionAccountIds(
  ...transactions: Pick<TransactionHistoryRecord, 'accountId' | 'relatedAccountId'>[]
): Set<string> {
  const accountIds = new Set<string>();
  for (const transaction of transactions) {
    accountIds.add(transaction.accountId);
    if (transaction.relatedAccountId) {
      accountIds.add(transaction.relatedAccountId);
    }
  }
  return accountIds;
}

async function insertTransactionRevision(
  database: SQLiteDatabase,
  id: string,
  previous: TransactionHistoryRecord,
  next: TransactionHistoryRecord,
  modificationType: 'EDIT' | 'DELETE',
  changedAt: string,
): Promise<void> {
  await database.runAsync(
    `INSERT INTO transaction_revisions (
      id, transaction_id, modification_type, previous_values, new_values, changed_at
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    id,
    previous.id,
    modificationType,
    JSON.stringify(previous),
    JSON.stringify(next),
    changedAt,
  );
}

export async function updateFinancialTransactionRecord(
  db: SQLiteDatabase,
  transactionId: string,
  update: PersistedTransactionUpdate,
): Promise<void> {
  if (!transactionId.trim() || !update.revisionId.trim()) {
    throw new Error('Transaction and revision identifiers are required.');
  }
  const occurredAt = validateFinancialFields(update);
  parseIsoDate(update.updatedAt, 'Modification timestamp');

  await withDatabaseTransaction(db, async (database) => {
    if (occurredAt.getTime() > Date.now()) {
      throw new Error('Future-dated transactions are not allowed.');
    }
    const previous = await getTransactionWithin(database, transactionId);
    if (!previous) {
      throw new Error('This transaction could not be found.');
    }
    if (previous.type === 'OPENING_BALANCE') {
      throw new Error('Opening balance entries cannot be edited.');
    }
    if (previous.voidedAt) {
      throw new Error('Deleted transactions cannot be edited.');
    }
    if (previous.type !== update.type) {
      throw new Error('A transaction type cannot be changed while editing.');
    }

    const nextFields = {
      ...update,
      occurredAt: update.occurredAt,
    };
    const newAccountStates = await getAffectedAccountStates(
      database,
      transactionAccountIds(nextFields),
    );
    for (const account of newAccountStates.values()) {
      assertNotBeforeAccountOpening(occurredAt, account);
    }
    const affectedAccountIds = transactionAccountIds(previous, nextFields);
    await getAffectedAccountStates(database, affectedAccountIds);

    const summaryBefore = calculateFinancialSummary(await getAccountsWithin(database));
    const result = await database.runAsync(
      `UPDATE transactions
       SET account_id = ?, related_account_id = ?, amount_centavos = ?,
           occurred_at = ?, category = ?, note = ?, updated_at = ?
       WHERE id = ? AND voided_at IS NULL`,
      update.accountId,
      update.relatedAccountId,
      update.amountCentavos,
      update.occurredAt,
      update.category,
      update.note,
      update.updatedAt,
      transactionId,
    );
    if (result.changes !== 1) {
      throw new Error('This transaction has already changed or was deleted.');
    }

    const next = await getTransactionWithin(database, transactionId);
    if (!next) {
      throw new Error('The updated transaction could not be verified.');
    }
    for (const accountId of affectedAccountIds) {
      await assertHistoricalBalancesRemainValid(database, accountId);
    }
    const summaryAfter = calculateFinancialSummary(await getAccountsWithin(database));
    assertOverallBalanceTransition(
      summaryBefore.overallCentavos,
      summaryAfter.overallCentavos,
      transactionEffect(next) - transactionEffect(previous),
    );
    await insertTransactionRevision(
      database,
      update.revisionId,
      previous,
      next,
      'EDIT',
      update.updatedAt,
    );
  });
}

export async function voidFinancialTransactionRecord(
  db: SQLiteDatabase,
  transactionId: string,
  revisionId: string,
  voidedAt: string,
): Promise<void> {
  if (!transactionId.trim() || !revisionId.trim()) {
    throw new Error('Transaction and revision identifiers are required.');
  }
  parseIsoDate(voidedAt, 'Deletion timestamp');

  await withDatabaseTransaction(db, async (database) => {
    const previous = await getTransactionWithin(database, transactionId);
    if (!previous) {
      throw new Error('This transaction could not be found.');
    }
    if (previous.type === 'OPENING_BALANCE') {
      throw new Error('Opening balance entries cannot be deleted.');
    }
    if (previous.voidedAt) {
      throw new Error('This transaction has already been deleted.');
    }

    const affectedAccountIds = transactionAccountIds(previous);
    await getAffectedAccountStates(database, affectedAccountIds);
    const summaryBefore = calculateFinancialSummary(await getAccountsWithin(database));
    const result = await database.runAsync(
      `UPDATE transactions SET voided_at = ?, updated_at = ?
       WHERE id = ? AND voided_at IS NULL`,
      voidedAt,
      voidedAt,
      transactionId,
    );
    if (result.changes !== 1) {
      throw new Error('This transaction has already changed or was deleted.');
    }

    const next = await getTransactionWithin(database, transactionId);
    if (!next) {
      throw new Error('The deleted transaction could not be verified.');
    }
    for (const accountId of affectedAccountIds) {
      await assertHistoricalBalancesRemainValid(database, accountId);
    }
    const summaryAfter = calculateFinancialSummary(await getAccountsWithin(database));
    assertOverallBalanceTransition(
      summaryBefore.overallCentavos,
      summaryAfter.overallCentavos,
      -transactionEffect(previous),
    );
    await insertTransactionRevision(
      database,
      revisionId,
      previous,
      next,
      'DELETE',
      voidedAt,
    );
  });
}
