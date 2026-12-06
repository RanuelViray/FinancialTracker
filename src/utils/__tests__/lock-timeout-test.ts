import { getLockTimeoutMilliseconds, hasLockTimeoutElapsed } from '@/utils/lock-timeout';

describe('application lock timeout policy', () => {
  it('uses the requested timeout and handles clock changes safely', () => {
    expect(getLockTimeoutMilliseconds('IMMEDIATELY')).toBe(0);
    expect(getLockTimeoutMilliseconds('30_SECONDS')).toBe(30_000);
    expect(getLockTimeoutMilliseconds('1_MINUTE')).toBe(60_000);
    expect(getLockTimeoutMilliseconds('5_MINUTES')).toBe(300_000);
    expect(hasLockTimeoutElapsed('30_SECONDS', 5_000, 35_000)).toBe(true);
    expect(hasLockTimeoutElapsed('30_SECONDS', 5_000, 34_999)).toBe(false);
    expect(hasLockTimeoutElapsed('30_SECONDS', 50_000, 40_000)).toBe(false);
  });
});
