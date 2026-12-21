import type { QueryCachePort } from "../app-platform/types";

/** Logs a failure rather than rejecting: a stale cache only costs a stale first paint. */
export function forgetQueryCache(task: Promise<void>): Promise<void> {
  return task.catch((error: unknown) => console.error("Couldn't clear the query cache.", error));
}

export async function sweepQueryCache(port: QueryCachePort, walletIds: ReadonlySet<string>): Promise<void> {
  if (walletIds.size === 0) return forgetQueryCache(port.clear());
  try {
    const stale = (await port.keys()).filter((key) => !walletIds.has(key));
    await Promise.all(stale.map((key) => forgetQueryCache(port.remove(key))));
  } catch (error) {
    console.error("Couldn't sweep the query cache.", error);
  }
}
