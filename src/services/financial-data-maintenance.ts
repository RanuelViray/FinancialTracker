import type { SQLiteDatabase } from 'expo-sqlite';

import { withDatabaseAccess, withDatabaseTransaction } from '@/database/access';
import {
  clearFinancialDataWithin,
  getFinancialDataCounts,
  readFinancialDataSnapshot,
  readFinancialDataSnapshotWithin,
  validateFinancialDataSnapshot,
} from '@/services/financial-data';

export type FinancialIntegrityReport = {
  ok: boolean;
  accounts: number;
  transactions: number;
  revisions: number;
  issues: string[];
};

async function assertDatabaseHealthy(database: SQLiteDatabase): Promise<void> {
  const integrityRows = await database.getAllAsync<{ integrity_check: string }>(
    'PRAGMA integrity_check',
  );
  if (integrityRows.length !== 1 || integrityRows[0]?.integrity_check !== 'ok') {
    throw new Error('SQLite integrity verification failed; the reset was rolled back.');
  }
  const foreignKeyRows = await database.getAllAsync<{ table: string }>(
    'PRAGMA foreign_key_check',
  );
  if (foreignKeyRows.length > 0) {
    throw new Error('SQLite foreign-key verification failed; the reset was rolled back.');
  }
}

export async function getFinancialDataCountSummary(db: SQLiteDatabase) {
  return getFinancialDataCounts(await readFinancialDataSnapshot(db));
}

export async function resetFinancialData(db: SQLiteDatabase): Promise<void> {
  await withDatabaseTransaction(db, async (database) => {
    await clearFinancialDataWithin(database);

    const snapshot = await readFinancialDataSnapshotWithin(database);
    const remaining = getFinancialDataCounts(snapshot);
    if (remaining.accounts !== 0 || remaining.transactions !== 0 || remaining.revisions !== 0) {
      throw new Error('Financial data reset did not remove all ledger records.');
    }
    await assertDatabaseHealthy(database);
  });
}

export async function verifyFinancialDataIntegrity(
  db: SQLiteDatabase,
): Promise<FinancialIntegrityReport> {
  return withDatabaseAccess(db, async (database) => {
    const issues: string[] = [];
    const integrityRows = await database.getAllAsync<{ integrity_check: string }>(
      'PRAGMA integrity_check',
    );
    if (integrityRows.length !== 1 || integrityRows[0]?.integrity_check !== 'ok') {
      issues.push('SQLite reported an internal database consistency issue.');
    }

    const foreignKeyRows = await database.getAllAsync<{ table: string }>(
      'PRAGMA foreign_key_check',
    );
    if (foreignKeyRows.length > 0) {
      issues.push(`SQLite reported ${foreignKeyRows.length} foreign-key issue(s).`);
    }

    const snapshot = await readFinancialDataSnapshotWithin(database);
    issues.push(...validateFinancialDataSnapshot(snapshot));
    const counts = getFinancialDataCounts(snapshot);
    return {
      ok: issues.length === 0,
      accounts: counts.accounts,
      transactions: counts.transactions,
      revisions: counts.revisions,
      issues: [...new Set(issues)].slice(0, 20),
    };
  });
}
