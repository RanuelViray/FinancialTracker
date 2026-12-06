import type { SQLiteDatabase } from 'expo-sqlite';

const databaseQueues = new WeakMap<SQLiteDatabase, Promise<void>>();

export async function withDatabaseAccess<T>(
  db: SQLiteDatabase,
  operation: (database: SQLiteDatabase) => Promise<T>,
): Promise<T> {
  const previous = databaseQueues.get(db) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });

  databaseQueues.set(db, current);
  await previous;

  try {
    return await operation(db);
  } finally {
    release();
    if (databaseQueues.get(db) === current) {
      databaseQueues.delete(db);
    }
  }
}

export async function withDatabaseTransaction<T>(
  db: SQLiteDatabase,
  operation: (database: SQLiteDatabase) => Promise<T>,
): Promise<T> {
  return withDatabaseAccess(db, async (database) => {
    let result!: T;
    await database.withTransactionAsync(async () => {
      result = await operation(database);
    });
    return result;
  });
}
