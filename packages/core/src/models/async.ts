/**
 * Runs `load` on the first call and gives every later call the same
 * result. A rejection isn't kept. The next call tries loading again.
 */
export function retryingOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | undefined;
  return () =>
    (cached ??= load().catch((error: unknown) => {
      cached = undefined;
      throw error;
    }));
}

export interface SingleFlight<A extends unknown[], T> {
  (...args: A): Promise<T>;
  readonly inFlight: Promise<T> | null;
}

/**
 * Starts `run` only when none is already running. A caller that
 * arrives while one is in progress gets that run's result instead,
 * regardless of the arguments it passed.
 */
export function singleFlight<A extends unknown[], T>(run: (...args: A) => Promise<T>): SingleFlight<A, T> {
  let inFlight: Promise<T> | null = null;
  const call = (...args: A): Promise<T> =>
    (inFlight ??= run(...args).finally(() => {
      inFlight = null;
    }));
  return Object.defineProperty(call, "inFlight", { get: () => inFlight }) as SingleFlight<A, T>;
}
