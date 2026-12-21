// An expired entry stays until it is read again or pushed out. A full cache pushes out the entry set longest ago.
export function keyedTtlCache<T>(ttlMs: number, nowMs: () => number, max = Infinity) {
  const entries = new Map<string, { value: T; expiresAt: number }>();
  return {
    get(key: string): T | undefined {
      const hit = entries.get(key);
      return hit && nowMs() < hit.expiresAt ? hit.value : undefined;
    },
    set(key: string, value: T): T {
      entries.delete(key);
      entries.set(key, { value, expiresAt: nowMs() + ttlMs });
      if (entries.size > max) entries.delete(entries.keys().next().value!);
      return value;
    },
    clear: () => entries.clear(),
  };
}

export function ttlCache<T>(ttlMs: number, nowMs: () => number) {
  const keyed = keyedTtlCache<T>(ttlMs, nowMs, 1);
  return {
    get: (): T | undefined => keyed.get(""),
    set: (value: T): T => keyed.set("", value),
  };
}
