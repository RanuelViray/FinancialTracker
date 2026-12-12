import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { derivePinHash, PIN_DERIVATION_ITERATIONS } from '@/services/pin-derivation';
import { isDevelopmentVariant } from '@/utils/app-variant';
import {
  measurePinStage,
  pinPerformanceNow,
  recordPinDuration,
  withPinDeadline,
} from '@/utils/pin-performance';

const IS_DEV_VARIANT = isDevelopmentVariant();
const PIN_STORAGE_KEY_V1 = IS_DEV_VARIANT
  ? 'financialtracker.dev.local-pin.v1'
  : 'financialtracker.local-pin.v1';
const PIN_STORAGE_KEY_V2 = IS_DEV_VARIANT
  ? 'financialtracker.dev.local-pin.v2'
  : 'financialtracker.local-pin.v2';
const MAX_PIN_FAILURES_BEFORE_DELAY = 5;
const INITIAL_RETRY_DELAY_MS = 30_000;
const MAX_RETRY_DELAY_MS = 30 * 60_000;
const PIN_VERIFICATION_TIMEOUT_MS = 15_000;

type PinCredential = {
  version: 1 | 2;
  salt: string;
  hash: string;
  iterations: number;
  failedAttempts: number;
  retryAt: number | null;
};

let pendingVerification: Promise<PinVerification> | null = null;

export type PinSetupStage =
  | 'preferences'
  | 'checking'
  | 'deriving'
  | 'saving'
  | 'verifying';
export type PinSetupProgress = (stage: PinSetupStage) => void;

export type PinStatus = {
  configured: boolean;
  failedAttempts: number;
  retryAt: number | null;
};

export type PinVerification = {
  success: boolean;
  retryAt: number | null;
};

function secureStoreStage<T>(stage: string, operation: () => Promise<T>): Promise<T> {
  return measurePinStage(stage, () =>
    withPinDeadline(
      operation(),
      `Secure credential storage timed out during ${stage}. Retry when storage is responsive.`,
      PIN_VERIFICATION_TIMEOUT_MS,
    ),
  );
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function parseCredential(value: string | null, expectedVersion: 1 | 2): PinCredential | null {
  if (value === null) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('Saved PIN information is unreadable. Access remains locked.');
  }
  if (
    parsed === null ||
    typeof parsed !== 'object' ||
    !('version' in parsed) ||
    parsed.version !== expectedVersion ||
    !('salt' in parsed) ||
    typeof parsed.salt !== 'string' ||
    !/^(?:[0-9a-f]{2}){16}$/i.test(parsed.salt) ||
    !('hash' in parsed) ||
    typeof parsed.hash !== 'string' ||
    !/^(?:[0-9a-f]{2}){32}$/i.test(parsed.hash) ||
    !('iterations' in parsed) ||
    parsed.iterations !== PIN_DERIVATION_ITERATIONS ||
    !('failedAttempts' in parsed) ||
    typeof parsed.failedAttempts !== 'number' ||
    !Number.isSafeInteger(parsed.failedAttempts) ||
    parsed.failedAttempts < 0 ||
    !('retryAt' in parsed) ||
    (parsed.retryAt !== null &&
      (typeof parsed.retryAt !== 'number' || !Number.isSafeInteger(parsed.retryAt)))
  ) {
    throw new Error('Saved PIN information is invalid. Access remains locked.');
  }
  return parsed as PinCredential;
}

async function readCredential(): Promise<PinCredential | null> {
  const available = await secureStoreStage(
    'secure_store_availability',
    () => SecureStore.isAvailableAsync(),
  );
  if (!available) {
    throw new Error('Secure credential storage is unavailable. Financial data remains locked.');
  }

  const currentValue = await secureStoreStage(
    'secure_store_read_v2',
    () => SecureStore.getItemAsync(PIN_STORAGE_KEY_V2),
  );
  if (currentValue !== null) {
    return parseCredential(currentValue, 2);
  }

  return parseCredential(
    await secureStoreStage(
      'secure_store_read_v1',
      () => SecureStore.getItemAsync(PIN_STORAGE_KEY_V1),
    ),
    1,
  );
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) {
    return false;
  }
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

export function calculatePinRetryAt(failedAttempts: number, now: number): number | null {
  if (failedAttempts < MAX_PIN_FAILURES_BEFORE_DELAY) {
    return null;
  }
  const exponent = Math.min(failedAttempts - MAX_PIN_FAILURES_BEFORE_DELAY, 6);
  const delay = Math.min(MAX_RETRY_DELAY_MS, INITIAL_RETRY_DELAY_MS * 2 ** exponent);
  return now + delay;
}

function validatePin(pin: string): void {
  if (!/^\d{6}$/.test(pin)) {
    throw new Error('Enter a six-digit PIN.');
  }
}

function sameCredential(left: PinCredential | null, right: PinCredential): boolean {
  return (
    left !== null &&
    left.version === right.version &&
    left.salt === right.salt &&
    left.hash === right.hash &&
    left.iterations === right.iterations &&
    left.failedAttempts === right.failedAttempts &&
    left.retryAt === right.retryAt
  );
}

async function writeCredential(
  key: string,
  credential: PinCredential,
  verifyReadBack: boolean,
): Promise<void> {
  await secureStoreStage('secure_store_write', () =>
    SecureStore.setItemAsync(key, JSON.stringify(credential)),
  );
  if (!verifyReadBack) {
    return;
  }
  const saved = parseCredential(
    await secureStoreStage('secure_store_read_back', () => SecureStore.getItemAsync(key)),
    credential.version,
  );
  if (!sameCredential(saved, credential)) {
    throw new Error('The saved PIN credential could not be verified.');
  }
}

async function saveNewCredential(
  pin: string,
  onProgress?: PinSetupProgress,
  verifyReadBack = true,
  cleanupOnFailure = true,
): Promise<void> {
  onProgress?.('deriving');
  const salt = await Crypto.getRandomBytesAsync(16);
  const saltHex = bytesToHex(salt);
  const credential: PinCredential = {
    version: 2,
    salt: saltHex,
    hash: await derivePinHash(pin, saltHex),
    iterations: PIN_DERIVATION_ITERATIONS,
    failedAttempts: 0,
    retryAt: null,
  };
  onProgress?.('saving');
  onProgress?.('verifying');
  try {
    await writeCredential(PIN_STORAGE_KEY_V2, credential, verifyReadBack);
  } catch (error) {
    if (cleanupOnFailure) {
      try {
        await secureStoreStage('secure_store_cleanup', () =>
          SecureStore.deleteItemAsync(PIN_STORAGE_KEY_V2),
        );
      } catch (cleanupError) {
        const detail =
          cleanupError instanceof Error ? cleanupError.message : 'Secure credential cleanup failed.';
        throw new Error(
          `PIN credential could not be verified and its partial write could not be removed. ${detail}`,
        );
      }
    }
    throw error;
  }
}

async function migrateLegacyCredential(credential: PinCredential): Promise<void> {
  const migrated: PinCredential = {
    ...credential,
    version: 2,
    failedAttempts: 0,
    retryAt: null,
  };
  try {
    await measurePinStage('credential_migration', async () => {
      await writeCredential(PIN_STORAGE_KEY_V2, migrated, true);
      await secureStoreStage('secure_store_remove_legacy', () =>
        SecureStore.deleteItemAsync(PIN_STORAGE_KEY_V1),
      );
    });
  } catch (error) {
    try {
      await secureStoreStage('secure_store_migration_rollback', () =>
        SecureStore.deleteItemAsync(PIN_STORAGE_KEY_V2),
      );
    } catch (cleanupError) {
      const detail =
        cleanupError instanceof Error ? cleanupError.message : 'Secure credential cleanup failed.';
      throw new Error(
        `PIN migration failed, and the replacement credential could not be removed. The original credential is retained. ${detail}`,
      );
    }
    throw error;
  }
}

export async function getPinStatus(now = Date.now()): Promise<PinStatus> {
  return withPinDeadline(
    measurePinStage('pin_status_total', async () => {
      const credential = await readCredential();
      return {
        configured: credential !== null,
        failedAttempts: credential?.failedAttempts ?? 0,
        retryAt:
          credential?.retryAt && credential.retryAt > now ? credential.retryAt : null,
      };
    }),
    'Secure PIN status check exceeded 15 seconds. Retry after confirming the app is responsive.',
    PIN_VERIFICATION_TIMEOUT_MS,
  );
}

export async function createLocalPin(
  pin: string,
  onProgress?: PinSetupProgress,
): Promise<void> {
  validatePin(pin);
  onProgress?.('checking');
  const current = await readCredential();
  if (current) {
    throw new Error('PIN protection is already enabled.');
  }
  await saveNewCredential(pin, onProgress);
}

async function performPinVerification(
  pin: string,
  now: number,
): Promise<PinVerification> {
  const startedAt = pinPerformanceNow();
  try {
    validatePin(pin);
    const credential = await readCredential();
    if (!credential) {
      throw new Error('PIN protection is not configured.');
    }
    if (credential.retryAt !== null && credential.retryAt > now) {
      return { success: false, retryAt: credential.retryAt };
    }

    const enteredHash = await derivePinHash(pin, credential.salt);
    if (constantTimeEqual(enteredHash, credential.hash)) {
      if (credential.version === 1) {
        await migrateLegacyCredential(credential);
      } else {
        await secureStoreStage('secure_store_reset_attempts', () =>
          SecureStore.setItemAsync(
            PIN_STORAGE_KEY_V2,
            JSON.stringify({ ...credential, failedAttempts: 0, retryAt: null }),
          ),
        );
      }
      return { success: true, retryAt: null };
    }

    const failedAttempts = credential.failedAttempts + 1;
    const retryAt = calculatePinRetryAt(failedAttempts, now);
    const key = credential.version === 1 ? PIN_STORAGE_KEY_V1 : PIN_STORAGE_KEY_V2;
    await secureStoreStage('secure_store_record_failure', () =>
      SecureStore.setItemAsync(
        key,
        JSON.stringify({ ...credential, failedAttempts, retryAt }),
      ),
    );
    return { success: false, retryAt };
  } finally {
    recordPinDuration('pin_verification_total', startedAt);
  }
}

export async function verifyLocalPin(
  pin: string,
  now = Date.now(),
): Promise<PinVerification> {
  if (pendingVerification) {
    throw new Error(
      'The previous PIN check is still finishing. Wait for it to complete before trying again.',
    );
  }

  const operation = performPinVerification(pin, now);
  pendingVerification = operation;
  const clearPending = () => {
    if (pendingVerification === operation) {
      pendingVerification = null;
    }
  };
  void operation.then(clearPending, clearPending);

  return withPinDeadline(
    operation,
    'PIN verification exceeded 15 seconds and is still finishing. Do not retry until it completes. For fast verification, use a Virave DEV build instead of Expo Go.',
    PIN_VERIFICATION_TIMEOUT_MS,
  );
}

export async function changeLocalPin(
  currentPin: string,
  newPin: string,
  now = Date.now(),
): Promise<PinVerification> {
  validatePin(newPin);
  const verification = await verifyLocalPin(currentPin, now);
  if (verification.success) {
    await saveNewCredential(newPin, undefined, false, false);
  }
  return verification;
}

export async function disableLocalPin(
  currentPin: string,
  now = Date.now(),
): Promise<PinVerification> {
  const verification = await verifyLocalPin(currentPin, now);
  if (verification.success) {
    await measurePinStage('secure_store_disable', async () => {
      await secureStoreStage('secure_store_disable_legacy', () =>
        SecureStore.deleteItemAsync(PIN_STORAGE_KEY_V1),
      );
      await secureStoreStage('secure_store_disable_current', () =>
        SecureStore.deleteItemAsync(PIN_STORAGE_KEY_V2),
      );
    });
  }
  return verification;
}
