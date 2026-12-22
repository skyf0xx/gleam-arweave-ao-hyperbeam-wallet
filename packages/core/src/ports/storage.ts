/**
 * The host provides a plain key/value store, so `core` never calls
 * browser storage APIs directly. Calling those from `core` would tie
 * it to the extension platform.
 *
 * Implemented by `apps/extension/src/adapters/storage.ts`. `core` never
 * imports that adapter, only this interface.
 *
 * Which storage area backs a given key is decided in the adapter, not
 * here. This interface stays shape-agnostic on purpose, so the adapter
 * can route session metadata to memory-only storage that clears on
 * browser close, while routing wallet records to persistent storage,
 * without either choice showing up in this interface.
 *
 * Every value read back through `get` or `watch` is untrusted. It may
 * have come from an older schema version, or be partly corrupted.
 * Callers, not this port, must re-validate its shape on every load.
 * This interface only moves bytes.
 */
export interface StoragePort {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  /**
   * Writes every entry in one atomic step. A reader or watcher sees
   * all of them or none. All keys must share one storage area; a mix
   * is rejected before anything writes, because not every platform can
   * commit across areas atomically. A null or undefined value is also
   * rejected before anything writes. Use `remove` to delete a key
   * instead. An empty list of entries resolves without writing anything.
   */
  setMany(entries: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
  watch<T>(key: string, cb: (value: T | null) => void): () => void;
}

/**
 * Throws when a `setMany` batch breaks its rules: keys from more than
 * one storage area, or a null or undefined value. Each key must
 * already be a valid, prefixed storage key.
 */
export function assertSetManyEntries(entries: Record<string, unknown>): void {
  const keys = Object.keys(entries);
  const areas = new Set(keys.map((key) => key.slice(0, key.indexOf(":"))));
  if (areas.size > 1) throw new Error(`setMany keys must share one storage area, got ${[...areas].join(", ")}.`);
  const nullish = keys.find((key) => entries[key] == null);
  if (nullish !== undefined) {
    throw new Error(`setMany value for "${nullish}" is null or undefined; use remove to delete a key.`);
  }
}
