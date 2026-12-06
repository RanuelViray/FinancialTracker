export function pinPerformanceNow(): number {
  return globalThis.performance?.now?.() ?? Date.now();
}

export function recordPinDuration(stage: string, startedAt: number): void {
  if (process.env.NODE_ENV !== 'development') {
    return;
  }
  console.info(
    `[PIN_PERF] ${stage} duration_ms=${(pinPerformanceNow() - startedAt).toFixed(1)}`,
  );
}

export async function measurePinStage<T>(
  stage: string,
  operation: () => Promise<T>,
): Promise<T> {
  const startedAt = pinPerformanceNow();
  try {
    return await operation();
  } finally {
    recordPinDuration(stage, startedAt);
  }
}

export async function withPinDeadline<T>(
  operation: Promise<T>,
  message: string,
  timeoutMs: number,
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  try {
    return await Promise.race([operation, deadline]);
  } finally {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  }
}
