import type { LockTimeout } from '@/types/preferences';

const LOCK_TIMEOUT_MS: Record<LockTimeout, number> = {
  IMMEDIATELY: 0,
  '30_SECONDS': 30_000,
  '1_MINUTE': 60_000,
  '5_MINUTES': 300_000,
};

export function getLockTimeoutMilliseconds(timeout: LockTimeout): number {
  return LOCK_TIMEOUT_MS[timeout];
}

export function hasLockTimeoutElapsed(
  timeout: LockTimeout,
  backgroundedAt: number,
  now: number,
): boolean {
  return Math.max(0, now - backgroundedAt) >= getLockTimeoutMilliseconds(timeout);
}
