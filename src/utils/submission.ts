export type SubmissionLock = {
  current: boolean;
};

export async function runSubmissionOnce<T>(
  lock: SubmissionLock,
  operation: () => Promise<T>,
): Promise<T | undefined> {
  if (lock.current) {
    return undefined;
  }

  lock.current = true;
  try {
    return await operation();
  } finally {
    lock.current = false;
  }
}
