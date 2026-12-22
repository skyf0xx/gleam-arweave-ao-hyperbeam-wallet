import { storage } from "wxt/utils/storage";
import type { StorageArea, StorageItemKey } from "wxt/utils/storage";
import { assertSetManyEntries, type StoragePort } from "@gleam/core";

// Keys need a `local:`, `session:` or `sync:` prefix. The adapter rejects a key without one, since `@wxt-dev/storage` would throw a vaguer error.
const VALID_AREAS: readonly StorageArea[] = ["local", "session", "sync", "managed"];

function assertStorageItemKey(key: string): StorageItemKey {
  const separatorIndex = key.indexOf(":");
  const area = separatorIndex === -1 ? "" : key.slice(0, separatorIndex);
  if (!VALID_AREAS.includes(area as StorageArea)) {
    throw new Error(
      `Invalid storage key "${key}": must be prefixed with one of ${VALID_AREAS.join(", ")} (e.g. "local:wallets").`,
    );
  }
  return key as StorageItemKey;
}

export class WxtStoragePort implements StoragePort {
  async get<T>(key: string): Promise<T | null> {
    return storage.getItem<T>(assertStorageItemKey(key));
  }

  async set<T>(key: string, value: T): Promise<void> {
    await storage.setItem<T>(assertStorageItemKey(key), value);
  }

  async setMany(entries: Record<string, unknown>): Promise<void> {
    const keys = Object.keys(entries).map(assertStorageItemKey);
    if (keys.length === 0) return;
    assertSetManyEntries(entries);
    // `setItems` groups keys by area into one `chrome.storage.<area>.set` call.
    // Chrome commits that call atomically. Per-key `setItem` calls are not atomic.
    await storage.setItems(keys.map((key) => ({ key, value: entries[key] })));
  }

  async remove(key: string): Promise<void> {
    await storage.removeItem(assertStorageItemKey(key));
  }

  watch<T>(key: string, cb: (value: T | null) => void): () => void {
    return storage.watch<T>(assertStorageItemKey(key), (newValue) => cb(newValue));
  }
}
