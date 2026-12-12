import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import { DATABASE_NAME } from '@/database/migrations';

export function shouldOfferOrphanedPinRecovery(
  platform: string,
  pinConfigured: boolean,
  databaseFilesExist: boolean,
): boolean {
  return platform === 'ios' && pinConfigured && !databaseFilesExist;
}

/**
 * Reads the same default database directory used by SQLiteProvider without opening the database.
 * A sidecar or journal counts as evidence that data may still exist, so recovery stays PIN-gated.
 */
export function hasFinancialDatabaseFiles(): boolean {
  const directory = SQLite.defaultDatabaseDirectory;
  if (typeof directory !== 'string' || directory.length === 0) {
    throw new Error('The local database location could not be verified. Access remains locked.');
  }

  return [
    DATABASE_NAME,
    `${DATABASE_NAME}-journal`,
    `${DATABASE_NAME}-wal`,
    `${DATABASE_NAME}-shm`,
  ].some((filename) => new File(directory, filename).exists);
}
