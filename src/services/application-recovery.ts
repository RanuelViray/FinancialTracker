import * as SQLite from 'expo-sqlite';

import { DATABASE_NAME } from '@/database/migrations';
import { completeExplicitPinRecoveryReset } from '@/services/local-pin';
import { hasFinancialDatabaseFiles } from '@/services/financial-database-files';

/** Destructive reset is invoked only after the recovery UI requires the user to type DELETE. */
export async function resetLocalApplicationAfterExplicitConfirmation(): Promise<void> {
  if (hasFinancialDatabaseFiles()) {
    await SQLite.deleteDatabaseAsync(DATABASE_NAME);
  }
  if (hasFinancialDatabaseFiles()) {
    throw new Error('Local database files remain. Access stays blocked; retry or restore a backup.');
  }
  await completeExplicitPinRecoveryReset();
}
