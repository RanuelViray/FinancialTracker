import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

import { pinPerformanceNow, recordPinDuration } from '@/utils/pin-performance';

export const PIN_DERIVATION_ITERATIONS = 600_000;

type NativePbkdf2 = typeof import('react-native-quick-crypto')['pbkdf2'];

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(value: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) {
    throw new Error('The saved PIN salt is invalid.');
  }
  return Uint8Array.from(value.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
}

function getNativePbkdf2(): NativePbkdf2 | null {
  try {
    // Load Nitro lazily so Expo Go can continue using the compatible JS fallback.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { NitroModules } = require(
      'react-native-nitro-modules',
    ) as typeof import('react-native-nitro-modules');
    if (!NitroModules.hasHybridObject('Pbkdf2')) {
      return null;
    }
    return (
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('react-native-quick-crypto') as typeof import('react-native-quick-crypto')
    ).pbkdf2;
  } catch {
    return null;
  }
}

export function isNativePinDerivationAvailable(): boolean {
  return getNativePbkdf2() !== null;
}

export async function derivePinHash(
  pin: string,
  saltHex: string,
  iterations = PIN_DERIVATION_ITERATIONS,
): Promise<string> {
  const nativeDerive = getNativePbkdf2();
  const stage = nativeDerive ? 'kdf_native_pbkdf2' : 'kdf_expo_go_js_fallback';
  const startedAt = pinPerformanceNow();

  try {
    const salt = hexToBytes(saltHex);
    const hash = nativeDerive
      ? await new Promise<Uint8Array>((resolve, reject) => {
          nativeDerive(pin, salt, iterations, 32, 'sha256', (error, derivedKey) => {
            if (error) {
              reject(error);
            } else if (derivedKey) {
              resolve(derivedKey);
            } else {
              reject(new Error('Native PIN derivation returned no verifier.'));
            }
          });
        })
      : await pbkdf2Async(sha256, pin, salt, {
          c: iterations,
          dkLen: 32,
          asyncTick: 10,
        });
    return bytesToHex(hash);
  } finally {
    recordPinDuration(stage, startedAt);
  }
}
