import { runSubmissionOnce, type SubmissionLock } from '@/utils/submission';

describe('runSubmissionOnce', () => {
  it('runs only one operation while a submission is pending', async () => {
    const lock: SubmissionLock = { current: false };
    let finish!: (value: string) => void;
    const operation = jest.fn(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );

    const first = runSubmissionOnce(lock, operation);
    const second = await runSubmissionOnce(lock, operation);

    expect(second).toBeUndefined();
    expect(operation).toHaveBeenCalledTimes(1);
    finish('saved');
    await expect(first).resolves.toBe('saved');
    expect(lock.current).toBe(false);
  });
});
