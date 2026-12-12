import * as SecureStore from 'expo-secure-store';

import { initializeDatabase } from '@/database/migrations';
import {
  calculatePinRetryAt,
  changeLocalPin,
  createLocalPin,
  disableLocalPin,
  getPinStatus,
  resolvePinBootstrapStatus,
  verifyLocalPin,
} from '@/services/local-pin';
import { createSQLiteTestDatabase } from '@/test-utils/SQLiteTestDatabase';

const mockSecureValues = new Map<string, string>();
const LEGACY_PIN_KEY = 'financialtracker.local-pin.v1';
const CURRENT_PIN_KEY = 'financialtracker.local-pin.v2';
const PIN_STATE_KEY = 'financialtracker.local-pin-state.v1';

jest.mock('expo-secure-store', () => ({
  isAvailableAsync: jest.fn(async () => true),
  getItemAsync: jest.fn(async (key: string) => mockSecureValues.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureValues.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureValues.delete(key);
  }),
}));

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: jest.fn(async (count: number) => new Uint8Array(count).fill(7)),
}));

jest.mock('@/services/pin-derivation', () => ({
  PIN_DERIVATION_ITERATIONS: 600_000,
  derivePinHash: jest.fn(async (pin: string, salt: string) =>
    Array.from({ length: 32 }, (_, index) =>
      (pin.charCodeAt(index % pin.length) ^ salt.charCodeAt(index % salt.length))
        .toString(16)
        .padStart(2, '0'),
    ).join(''),
  ),
}));

describe('local PIN protection', () => {
  beforeEach(() => {
    mockSecureValues.clear();
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('creates a protected credential and verifies only the matching PIN', async () => {
    expect(await getPinStatus()).toMatchObject({ configured: false });
    await createLocalPin('123456');
    expect([...mockSecureValues.values()][0]).not.toContain('123456');
    expect(await getPinStatus()).toMatchObject({ configured: true, failedAttempts: 0 });

    expect(await verifyLocalPin('654321', 1_000)).toEqual({
      success: false,
      retryAt: null,
    });
    expect(await getPinStatus()).toMatchObject({ failedAttempts: 1 });
    expect(await verifyLocalPin('123456', 2_000)).toEqual({
      success: true,
      retryAt: null,
    });
    expect(await getPinStatus()).toMatchObject({ failedAttempts: 0 });
  });

  it('persists escalating retry delays and protects changes and disabling', async () => {
    await createLocalPin('123456');
    const firstDelay = calculatePinRetryAt(5, 1_000);
    const secondDelay = calculatePinRetryAt(6, 1_000);
    expect(firstDelay).toBe(31_000);
    expect(secondDelay).toBe(61_000);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await verifyLocalPin('000000', 10_000);
    }
    expect(await getPinStatus(20_000)).toMatchObject({ failedAttempts: 5, retryAt: 40_000 });
    expect(await verifyLocalPin('123456', 20_000)).toEqual({
      success: false,
      retryAt: 40_000,
    });

    expect(await changeLocalPin('123456', '654321', 40_000)).toMatchObject({ success: true });
    expect(await verifyLocalPin('654321')).toMatchObject({ success: true });
    expect(await disableLocalPin('000000')).toMatchObject({ success: false });
    expect(await disableLocalPin('654321')).toMatchObject({ success: true });
    expect(await getPinStatus()).toMatchObject({ configured: false });
  });

  it('fails closed when secure storage is unavailable or its record is corrupt', async () => {
    jest.mocked(SecureStore.isAvailableAsync).mockResolvedValueOnce(false);
    await expect(getPinStatus()).rejects.toThrow('Secure credential storage is unavailable');

    mockSecureValues.set(LEGACY_PIN_KEY, '{');
    await expect(getPinStatus()).rejects.toThrow('Saved PIN information is unreadable');
  });

  it('marks a genuine fresh install as intentionally unprotected before database creation', async () => {
    await expect(resolvePinBootstrapStatus(false)).resolves.toMatchObject({ decision: 'no-pin' });
    expect(mockSecureValues.get(PIN_STATE_KEY)).toBe('disabled');
  });

  it('sends legacy databases with missing or corrupted credentials to recovery', async () => {
    await expect(resolvePinBootstrapStatus(true)).resolves.toMatchObject({
      decision: 'recovery-required',
    });
    mockSecureValues.set(LEGACY_PIN_KEY, '{');
    await expect(resolvePinBootstrapStatus(true)).resolves.toMatchObject({
      decision: 'recovery-required',
    });
  });

  it('preserves an intentional no-PIN marker for existing financial data', async () => {
    mockSecureValues.set(PIN_STATE_KEY, 'disabled');
    await expect(resolvePinBootstrapStatus(true)).resolves.toMatchObject({ decision: 'no-pin' });
  });

  it('fails closed on corrupted authentication metadata and retries SecureStore outages', async () => {
    mockSecureValues.set(PIN_STATE_KEY, 'unknown-state');
    await expect(resolvePinBootstrapStatus(true)).resolves.toMatchObject({
      decision: 'recovery-required',
    });

    jest.mocked(SecureStore.isAvailableAsync).mockResolvedValueOnce(false);
    await expect(resolvePinBootstrapStatus(true)).rejects.toThrow(
      'Secure credential storage is unavailable',
    );
  });

  it('requires a valid credential for protected and interrupted PIN states', async () => {
    await createLocalPin('123456');
    await expect(resolvePinBootstrapStatus(true)).resolves.toMatchObject({
      decision: 'pin-required',
      pinStatus: { configured: true },
    });
    mockSecureValues.delete(CURRENT_PIN_KEY);
    await expect(resolvePinBootstrapStatus(true)).resolves.toMatchObject({
      decision: 'recovery-required',
    });
  });

  it('verifies and migrates an existing version 1 credential without changing its verifier', async () => {
    await createLocalPin('123456');
    const currentCredential = JSON.parse(mockSecureValues.get(CURRENT_PIN_KEY)!) as {
      salt: string;
      hash: string;
      iterations: number;
      failedAttempts: number;
      retryAt: number | null;
    };
    mockSecureValues.delete(CURRENT_PIN_KEY);
    mockSecureValues.set(
      LEGACY_PIN_KEY,
      JSON.stringify({ ...currentCredential, version: 1 }),
    );

    await expect(verifyLocalPin('123456')).resolves.toMatchObject({ success: true });

    const migrated = JSON.parse(mockSecureValues.get(CURRENT_PIN_KEY)!) as typeof currentCredential & {
      version: number;
    };
    expect(migrated.version).toBe(2);
    expect(migrated.salt).toBe(currentCredential.salt);
    expect(migrated.hash).toBe(currentCredential.hash);
    expect(migrated.iterations).toBe(currentCredential.iterations);
    expect(mockSecureValues.has(LEGACY_PIN_KEY)).toBe(false);
  });

  it('preserves existing SQLite accounts and ledger entries during PIN migration', async () => {
    const { db, raw, close } = createSQLiteTestDatabase();
    try {
      await initializeDatabase(db);
      await raw.runAsync(
        `INSERT INTO accounts
          (id, name, account_type, classification, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        'cash-account',
        'Cash',
        'PHYSICAL_CASH',
        'CURRENT',
        '#14532D',
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z',
      );
      await raw.runAsync(
        `INSERT INTO transactions
          (id, type, account_id, amount_centavos, occurred_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        'opening-balance',
        'OPENING_BALANCE',
        'cash-account',
        125000,
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z',
      );

      await createLocalPin('123456');
      const currentCredential = JSON.parse(mockSecureValues.get(CURRENT_PIN_KEY)!) as {
        salt: string;
        hash: string;
        iterations: number;
        failedAttempts: number;
        retryAt: number | null;
      };
      mockSecureValues.delete(CURRENT_PIN_KEY);
      mockSecureValues.set(
        LEGACY_PIN_KEY,
        JSON.stringify({ ...currentCredential, version: 1 }),
      );
      await verifyLocalPin('123456');

      await expect(
        raw.getAllAsync('SELECT id, name FROM accounts'),
      ).resolves.toEqual([{ id: 'cash-account', name: 'Cash' }]);
      await expect(
        raw.getAllAsync('SELECT id, amount_centavos FROM transactions'),
      ).resolves.toEqual([{ id: 'opening-balance', amount_centavos: 125000 }]);
    } finally {
      close();
    }
  });

  it('keeps the original credential when migration cannot commit', async () => {
    await createLocalPin('123456');
    const currentCredential = JSON.parse(mockSecureValues.get(CURRENT_PIN_KEY)!);
    mockSecureValues.delete(CURRENT_PIN_KEY);
    mockSecureValues.set(
      LEGACY_PIN_KEY,
      JSON.stringify({ ...currentCredential, version: 1 }),
    );
    jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('write failed'));

    await expect(verifyLocalPin('123456')).rejects.toThrow('write failed');
    expect(mockSecureValues.has(CURRENT_PIN_KEY)).toBe(false);
    expect(JSON.parse(mockSecureValues.get(LEGACY_PIN_KEY)!).version).toBe(1);
  });

  it('times out a pending check without allowing a duplicate or late unlock result', async () => {
    await createLocalPin('123456');
    const storedHash = JSON.parse(mockSecureValues.get(CURRENT_PIN_KEY)!).hash as string;
    let finishDerivation!: (hash: string) => void;
    const { derivePinHash } = jest.requireMock('@/services/pin-derivation') as {
      derivePinHash: jest.Mock;
    };
    derivePinHash.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        finishDerivation = resolve;
      }),
    );

    jest.useFakeTimers();
    const firstAttempt = verifyLocalPin('123456');
    for (let index = 0; index < 10; index += 1) {
      await Promise.resolve();
    }
    expect(derivePinHash).toHaveBeenCalled();

    const firstFailure = expect(firstAttempt).rejects.toThrow('exceeded 15 seconds');
    await jest.advanceTimersByTimeAsync(15_000);
    await firstFailure;
    await expect(verifyLocalPin('654321')).rejects.toThrow(
      'previous PIN check is still finishing',
    );

    finishDerivation(storedHash);
    for (let index = 0; index < 10; index += 1) {
      await Promise.resolve();
    }
    expect(mockSecureValues.has(CURRENT_PIN_KEY)).toBe(true);
    jest.useRealTimers();
  });

  it('removes a partial credential when SecureStore rejects its write', async () => {
    jest.mocked(SecureStore.setItemAsync)
      .mockImplementationOnce(async (key, value) => { mockSecureValues.set(key, value); })
      .mockRejectedValueOnce(new Error('write failed'));

    await expect(createLocalPin('123456')).rejects.toThrow('write failed');
    expect(await getPinStatus()).toMatchObject({ configured: false });
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(CURRENT_PIN_KEY);
  });

  it('does not persist a credential when derivation fails', async () => {
    const { derivePinHash } = jest.requireMock('@/services/pin-derivation') as {
      derivePinHash: jest.Mock;
    };
    derivePinHash.mockRejectedValueOnce(new Error('derivation failed'));

    await expect(createLocalPin('123456')).rejects.toThrow('derivation failed');
    expect(jest.mocked(SecureStore.setItemAsync).mock.calls.some(([key]) => key === CURRENT_PIN_KEY)).toBe(false);
    expect(await getPinStatus()).toMatchObject({ configured: false });
  });

  it('fails explicitly when a partial credential cannot be removed', async () => {
    jest.mocked(SecureStore.setItemAsync)
      .mockImplementationOnce(async (key, value) => { mockSecureValues.set(key, value); })
      .mockRejectedValueOnce(new Error('write failed'));
    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValueOnce(
      new Error('delete failed'),
    );

    await expect(createLocalPin('123456')).rejects.toThrow(
      'partial write could not be removed. delete failed',
    );
  });

  it('persists credentials so status and verification survive service reinitialization', async () => {
    await createLocalPin('123456');
    jest.resetModules();

    const reloadedService =
      jest.requireActual<typeof import('@/services/local-pin')>('@/services/local-pin');
    expect(await reloadedService.getPinStatus()).toMatchObject({ configured: true });
    expect(await reloadedService.verifyLocalPin('123456')).toMatchObject({
      success: true,
    });
  });
});
