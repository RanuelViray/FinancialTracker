import { pbkdf2 as nodePbkdf2 } from 'node:crypto';
import { derivePinHash } from '@/services/pin-derivation';

const mockHasHybridObject = jest.fn((_name: string) => false);
const mockNativePbkdf2 = jest.fn();

jest.mock('react-native-nitro-modules', () => ({
  NitroModules: {
    hasHybridObject: (name: string) => mockHasHybridObject(name),
  },
}));

jest.mock('react-native-quick-crypto', () => ({
  pbkdf2: (
    password: string,
    salt: Uint8Array,
    iterations: number,
    keyLength: number,
    digest: string,
    callback: (error: Error | null, result?: Uint8Array) => void,
  ) => mockNativePbkdf2(password, salt, iterations, keyLength, digest, callback),
}));

describe('PIN password derivation', () => {
  beforeEach(() => {
    mockHasHybridObject.mockReset();
    mockHasHybridObject.mockReturnValue(false);
    mockNativePbkdf2.mockReset();
  });

  it('matches the PBKDF2-HMAC-SHA256 RFC test vector', async () => {
    const hash = await derivePinHash('password', '73616c74', 1);
    expect(hash).toBe(
      '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b',
    );
  });

  it('uses the single asynchronous native PBKDF2 call when Nitro is available', async () => {
    mockHasHybridObject.mockReturnValue(true);
    mockNativePbkdf2.mockImplementation(
      (
        password: string,
        salt: Uint8Array,
        iterations: number,
        keyLength: number,
        digest: string,
        callback: (error: Error | null, result?: Uint8Array) => void,
      ) => {
        nodePbkdf2(password, salt, iterations, keyLength, digest, callback);
      },
    );

    await expect(derivePinHash('password', '73616c74', 1)).resolves.toBe(
      '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b',
    );
    expect(mockNativePbkdf2).toHaveBeenCalledTimes(1);
  });
});
