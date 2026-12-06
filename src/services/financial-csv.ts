import type { SQLiteDatabase } from 'expo-sqlite';

import { withDatabaseAccess } from '@/database/access';
import { getManilaMonthRange } from '@/utils/transaction-date';

export type FinancialCsvFilters = {
  accountId: string | null;
  month: { year: number; month: number } | null;
};

type CsvTransactionRow = {
  id: string;
  type: string;
  account_id: string;
  account_name: string;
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

function protectSpreadsheetCell(value: string): string {
  return /^[\s\u0000-\u001f]*[=+\-@]/.test(value) ? `'${value}` : value;
}

function csvCell(value: string | number | null): string {
  const safeValue = protectSpreadsheetCell(value === null ? '' : String(value));
  return `"${safeValue.replace(/"/g, '""')}"`;
}

function formatPhpAmount(amountCentavos: string): string {
  const amount = BigInt(amountCentavos);
  if (amount < 0n) {
    throw new RangeError('The CSV export contains an invalid financial amount.');
  }
  const wholePesos = amount / 100n;
  const centavos = (amount % 100n).toString().padStart(2, '0');
  return `${wholePesos}.${centavos}`;
}

export async function createFinancialCsv(
  db: SQLiteDatabase,
  filters: FinancialCsvFilters,
): Promise<string> {
  if (filters.accountId !== null && !filters.accountId.trim()) {
    throw new Error('Choose a valid account for the CSV export.');
  }

  const parameters: (string | null)[] = [];
  const conditions: string[] = [];
  if (filters.month) {
    const range = getManilaMonthRange(filters.month.year, filters.month.month);
    conditions.push('t.occurred_at >= ?', 't.occurred_at < ?');
    parameters.push(range.startInclusive, range.endExclusive);
  }
  if (filters.accountId) {
    conditions.push('(t.account_id = ? OR t.related_account_id = ?)');
    parameters.push(filters.accountId, filters.accountId);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await withDatabaseAccess(db, (database) =>
    database.getAllAsync<CsvTransactionRow>(
      `SELECT t.id, t.type, t.account_id, source.name AS account_name,
              t.related_account_id, destination.name AS related_account_name,
              CAST(t.amount_centavos AS TEXT) AS amount_centavos,
              t.occurred_at, t.created_at, t.updated_at, t.voided_at,
              t.category, t.note
       FROM transactions t
       JOIN accounts source ON source.id = t.account_id
       LEFT JOIN accounts destination ON destination.id = t.related_account_id
       ${whereClause}
       ORDER BY t.occurred_at ASC, t.created_at ASC, t.id ASC`,
      ...parameters,
    ),
  );

  const header = [
    'transaction_id',
    'type',
    'occurred_at',
    'account',
    'related_account',
    'amount_php',
    'category',
    'note',
    'status',
    'created_at',
    'updated_at',
    'voided_at',
  ];
  const lines = [
    header.map(csvCell).join(','),
    ...rows.map((row) =>
      [
        row.id,
        row.type,
        row.occurred_at,
        row.account_name,
        row.related_account_name,
        formatPhpAmount(row.amount_centavos),
        row.category,
        row.note,
        row.voided_at === null ? 'ACTIVE' : 'VOIDED',
        row.created_at,
        row.updated_at,
        row.voided_at,
      ]
        .map(csvCell)
        .join(','),
    ),
  ];

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
