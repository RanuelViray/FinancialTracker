import {
  AESEncryptionKey,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
  getRandomBytesAsync,
} from 'expo-crypto';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import type { SQLiteDatabase } from 'expo-sqlite';

import { withDatabaseTransaction } from '@/database/access';
import {
  readFinancialDataSnapshot,
  readFinancialDataSnapshotWithin,
  replaceFinancialDataWithin,
  inspectFinancialDataSnapshot,
  validateFinancialDataSnapshot,
  type FinancialDataSnapshot,
} from '@/services/financial-data';
import { DATABASE_VERSION } from '@/database/migrations';

const BACKUP_FORMAT = 'financialtracker-encrypted-backup';
const BACKUP_FORMAT_VERSION = 1;
const BACKUP_KDF = 'PBKDF2-HMAC-SHA256';
const BACKUP_CIPHER = 'AES-256-GCM';
const BACKUP_KDF_ITERATIONS = 600_000;
const BACKUP_SALT_BYTES = 16;
const BACKUP_KEY_BYTES = 32;
const MAX_BACKUP_SIZE_BYTES = 50 * 1024 * 1024;
function backupAdditionalData(databaseVersion: number): Uint8Array {
  return utf8ToBytes(
    `${BACKUP_FORMAT}|${BACKUP_FORMAT_VERSION}|${BACKUP_KDF}|${BACKUP_KDF_ITERATIONS}|${BACKUP_CIPHER}|${databaseVersion}`,
  );
}

type BackupEnvelope = {
  format: typeof BACKUP_FORMAT;
  formatVersion: typeof BACKUP_FORMAT_VERSION;
  databaseVersion: number;
  kdf: typeof BACKUP_KDF;
  iterations: typeof BACKUP_KDF_ITERATIONS;
  salt: string;
  cipher: typeof BACKUP_CIPHER;
  payload: string;
};

type BackupPayload = {
  format: typeof BACKUP_FORMAT;
  formatVersion: typeof BACKUP_FORMAT_VERSION;
  databaseVersion: number;
  createdAt: string;
  data: FinancialDataSnapshot;
};

export type ValidatedFinancialBackup = {
  snapshot: FinancialDataSnapshot;
  createdAt: string;
  preview: {
    accounts: number;
    transactions: number;
    voidedTransactions: number;
    revisions: number;
    balanceCentavos: number;
  };
};

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(value: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2}){16}$/i.test(value)) {
    throw new Error('The encrypted backup has an invalid salt.');
  }
  return Uint8Array.from(
    value.match(/.{2}/g) ?? [],
    (byte) => Number.parseInt(byte, 16),
  );
}

function decodeUtf8(bytes: Uint8Array): string {
  try {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    return decodeURIComponent(escape(binary));
  } catch {
    throw new Error('The encrypted backup contains unreadable text.');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseEnvelope(value: string): BackupEnvelope {
  if (value.length > MAX_BACKUP_SIZE_BYTES) {
    throw new Error('This backup exceeds the 50 MB size limit.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('This file is not a readable Virave backup.');
  }
  if (
    !isRecord(parsed) ||
    parsed.format !== BACKUP_FORMAT ||
    parsed.formatVersion !== BACKUP_FORMAT_VERSION ||
    ![4, 5, DATABASE_VERSION].includes(parsed.databaseVersion as number) ||
    parsed.kdf !== BACKUP_KDF ||
    parsed.iterations !== BACKUP_KDF_ITERATIONS ||
    typeof parsed.salt !== 'string' ||
    !/^(?:[0-9a-f]{2}){16}$/i.test(parsed.salt) ||
    parsed.cipher !== BACKUP_CIPHER ||
    typeof parsed.payload !== 'string' ||
    !/^[A-Za-z0-9+/]+=*$/.test(parsed.payload) ||
    parsed.payload.length < 40
  ) {
    throw new Error('This backup format is invalid or is not supported by this app version.');
  }
  return parsed as BackupEnvelope;
}

async function deriveBackupKey(
  password: string,
  salt: Uint8Array,
): Promise<Uint8Array> {
  return pbkdf2Async(sha256, utf8ToBytes(password), salt, {
    c: BACKUP_KDF_ITERATIONS,
    dkLen: BACKUP_KEY_BYTES,
    asyncTick: 10,
  });
}

function assertPassword(password: string): void {
  if (password.length < 12 || password.length > 128 || password.trim().length === 0) {
    throw new Error('Use a backup passphrase between 12 and 128 characters.');
  }
}

export async function createEncryptedFinancialBackup(
  db: SQLiteDatabase,
  password: string,
  createdAt = new Date().toISOString(),
): Promise<string> {
  assertPassword(password);
  const data = await readFinancialDataSnapshot(db);
  const issues = validateFinancialDataSnapshot(data);
  if (issues.length > 0) {
    throw new Error(`Backup was not created because local data failed validation: ${issues[0]}`);
  }
  if (!Number.isFinite(new Date(createdAt).getTime())) {
    throw new Error('A valid backup creation timestamp is required.');
  }

  const salt = await getRandomBytesAsync(BACKUP_SALT_BYTES);
  const derivedKey = await deriveBackupKey(password, salt);
  try {
    const encryptionKey = await AESEncryptionKey.import(derivedKey);
    const payload: BackupPayload = {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      databaseVersion: DATABASE_VERSION,
      createdAt,
      data,
    };
    const sealed = await aesEncryptAsync(
      utf8ToBytes(JSON.stringify(payload)),
      encryptionKey,
      { additionalData: backupAdditionalData(DATABASE_VERSION) },
    );
    const combined = await sealed.combined('base64');
    if (typeof combined !== 'string') {
      throw new Error('The encrypted backup could not be encoded.');
    }
    const envelope: BackupEnvelope = {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      databaseVersion: DATABASE_VERSION,
      kdf: BACKUP_KDF,
      iterations: BACKUP_KDF_ITERATIONS,
      salt: bytesToHex(salt),
      cipher: BACKUP_CIPHER,
      payload: combined,
    };
    const serialized = JSON.stringify(envelope);
    if (serialized.length > MAX_BACKUP_SIZE_BYTES) {
      throw new Error('This backup exceeds the 50 MB size limit.');
    }
    return serialized;
  } finally {
    derivedKey.fill(0);
    salt.fill(0);
  }
}

export async function inspectEncryptedFinancialBackup(
  serialized: string,
  password: string,
): Promise<ValidatedFinancialBackup> {
  assertPassword(password);
  const envelope = parseEnvelope(serialized);
  const salt = hexToBytes(envelope.salt);
  const derivedKey = await deriveBackupKey(password, salt);
  try {
    const encryptionKey = await AESEncryptionKey.import(derivedKey);
    let plaintext: Uint8Array;
    try {
      plaintext = await aesDecryptAsync(
        AESSealedData.fromCombined(envelope.payload),
        encryptionKey,
        { output: 'bytes', additionalData: backupAdditionalData(envelope.databaseVersion) },
      );
    } catch {
      throw new Error('The backup could not be decrypted. Check the passphrase and file integrity.');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(decodeUtf8(plaintext));
    } catch (error) {
      if (error instanceof Error && error.message.includes('backup contains')) {
        throw error;
      }
      throw new Error('The decrypted backup contains invalid data.');
    } finally {
      plaintext.fill(0);
    }

    if (
      !isRecord(parsed) ||
      parsed.format !== BACKUP_FORMAT ||
      parsed.formatVersion !== BACKUP_FORMAT_VERSION ||
      parsed.databaseVersion !== envelope.databaseVersion ||
      typeof parsed.createdAt !== 'string' ||
      !Number.isFinite(new Date(parsed.createdAt).getTime()) ||
      !isRecord(parsed.data)
    ) {
      throw new Error('The decrypted backup has an invalid or unsupported structure.');
    }
    const data = parsed.data as unknown as FinancialDataSnapshot;
    const analysis = inspectFinancialDataSnapshot(data);
    if (analysis.issues.length > 0 || analysis.balanceCentavos === null) {
      throw new Error(`The backup was rejected because its financial data is invalid: ${analysis.issues[0] ?? 'The overall balance is outside the supported range.'}`);
    }

    return {
      snapshot: data,
      createdAt: parsed.createdAt,
      preview: {
        accounts: data.accounts.length,
        transactions: data.transactions.length,
        voidedTransactions: data.transactions.filter(
          (transaction) => transaction.voided_at !== null,
        ).length,
        revisions: data.revisions.length,
        balanceCentavos: analysis.balanceCentavos,
      },
    };
  } finally {
    derivedKey.fill(0);
    salt.fill(0);
  }
}

async function assertDatabaseHealthy(database: SQLiteDatabase): Promise<void> {
  const integrityRows = await database.getAllAsync<{ integrity_check: string }>(
    'PRAGMA integrity_check',
  );
  if (integrityRows.length !== 1 || integrityRows[0]?.integrity_check !== 'ok') {
    throw new Error('SQLite integrity verification failed; the replacement was rolled back.');
  }
  const foreignKeyRows = await database.getAllAsync<{ table: string }>(
    'PRAGMA foreign_key_check',
  );
  if (foreignKeyRows.length > 0) {
    throw new Error('SQLite foreign-key verification failed; the replacement was rolled back.');
  }
}

export async function restoreFinancialData(
  db: SQLiteDatabase,
  backup: ValidatedFinancialBackup,
): Promise<void> {
  const issues = validateFinancialDataSnapshot(backup.snapshot);
  if (issues.length > 0) {
    throw new Error(`Restore was not started because backup data failed validation: ${issues[0]}`);
  }

  await withDatabaseTransaction(db, async (database) => {
    await replaceFinancialDataWithin(database, backup.snapshot);
    const restored = await readFinancialDataSnapshotWithin(database);
    const restoredIssues = validateFinancialDataSnapshot(restored);
    if (restoredIssues.length > 0) {
      throw new Error(`Restored data failed verification: ${restoredIssues[0]}`);
    }
    await assertDatabaseHealthy(database);
  });
}
