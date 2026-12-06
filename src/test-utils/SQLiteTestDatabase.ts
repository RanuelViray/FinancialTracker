import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';

class SQLiteTestDatabase {
  private readonly database: DatabaseSync;

  constructor(databaseName: string) {
    this.database = new DatabaseSync(databaseName);
  }

  async execAsync(sql: string): Promise<void> {
    this.database.exec(sql);
  }

  async runAsync(sql: string, ...params: SQLInputValue[]) {
    return this.database.prepare(sql).run(...params);
  }

  async getFirstAsync<T>(sql: string, ...params: SQLInputValue[]): Promise<T | null> {
    return (this.database.prepare(sql).get(...params) as T | undefined) ?? null;
  }

  async getAllAsync<T>(sql: string, ...params: SQLInputValue[]): Promise<T[]> {
    return this.database.prepare(sql).all(...params) as T[];
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      await task();
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    this.database.close();
  }
}

export function createSQLiteTestDatabase(databaseName = ':memory:') {
  const testDatabase = new SQLiteTestDatabase(databaseName);
  return {
    db: testDatabase as unknown as SQLiteDatabase,
    raw: testDatabase,
    close: () => testDatabase.close(),
  };
}
