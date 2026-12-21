import { assertSetManyEntries, createSerializer, KeyWatchers, retryingOnce, type StoragePort } from "@gleam/core";
import { requestChannel, type WorkerScope } from "./comlink-guard";
import { STORE_REQUEST, type SqliteStore, type StoredRow } from "./sqlite-channel";

type Area = "local" | "session";

function areaOf(key: string): Area {
  const area = key.slice(0, key.indexOf(":"));
  if (area !== "local" && area !== "session") {
    throw new Error(`Invalid storage key "${key}": must start with "local:" or "session:".`);
  }
  return area;
}

/**
 * Fails the load instead of reading a damaged row as missing. Otherwise the app
 * would offer a new wallet and overwrite the sealed keys.
 */
function parseRow(key: string, json: string): [string, unknown] {
  try {
    return [key, JSON.parse(json) as unknown];
  } catch {
    throw new Error(`Gleam's stored "${key}" is damaged, so storage won't load.`);
  }
}

/**
 * `StoragePort` for the runtime worker. `session:` keys live only in memory.
 * `local:` keys persist in SQLite through `store`. A write commits to SQLite
 * before the memory copy changes. Readers see a whole `setMany` batch or none.
 */
export class MobileStoragePort implements StoragePort {
  private readonly session = new Map<string, unknown>();
  private readonly local = retryingOnce(async () => new Map((await this.store.load()).map(([key, json]) => parseRow(key, json))));
  private readonly serializeWrites = createSerializer();
  private readonly watchers = new KeyWatchers();

  constructor(private readonly store: Pick<SqliteStore, "load" | "write">) {
    this.local().catch(() => {});
  }

  async get<T>(key: string): Promise<T | null> {
    const value = areaOf(key) === "session" ? this.session.get(key) : (await this.local()).get(key);
    return value === undefined ? null : (structuredClone(value) as T);
  }

  async set<T>(key: string, value: T): Promise<void> {
    if (value == null) return this.remove(key);
    await this.commit(areaOf(key), { [key]: value }, []);
  }

  async setMany(entries: Record<string, unknown>): Promise<void> {
    const keys = Object.keys(entries);
    if (keys.length === 0) return;
    const areas = keys.map(areaOf);
    assertSetManyEntries(entries);
    await this.commit(areas[0]!, entries, []);
  }

  async remove(key: string): Promise<void> {
    await this.commit(areaOf(key), {}, [key]);
  }

  watch<T>(key: string, cb: (value: T | null) => void): () => void {
    return this.watchers.watch(key, cb);
  }

  private async commit(area: Area, puts: Record<string, unknown>, deletes: string[]): Promise<void> {
    // Cloned before the first await. A caller who edits the object after the
    // call does not change what is written.
    const values = Object.entries(puts).map(([key, value]) => [key, structuredClone(value)] as const);
    if (area === "session") return this.apply(this.session, values, deletes);

    return this.serializeWrites(async () => {
      const local = await this.local();
      const rows: StoredRow[] = values.map(([key, value]) => [key, JSON.stringify(value)]);
      const removed = deletes.filter((key) => local.has(key));
      if (rows.length === 0 && removed.length === 0) return;
      await this.store.write(rows, removed);
      // Read back from the stored JSON. Memory then matches what a restart loads.
      this.apply(
        local,
        rows.map(([key, json]) => [key, JSON.parse(json) as unknown]),
        removed,
      );
    });
  }

  private apply(area: Map<string, unknown>, values: ReadonlyArray<readonly [string, unknown]>, deletes: string[]): void {
    const removed = deletes.filter((key) => area.delete(key));
    for (const [key, value] of values) area.set(key, value);
    // Watchers are notified only after every entry is in place. No watcher sees part of a batch.
    for (const [key, value] of values) this.notify(key, value);
    for (const key of removed) this.notify(key, null);
  }

  private notify(key: string, value: unknown): void {
    for (const listener of this.watchers.of(key)) {
      // The write has committed. A failing watcher must not make it look uncommitted.
      try {
        listener(structuredClone(value));
      } catch (error) {
        console.error(`A watcher of "${key}" failed.`, error);
      }
    }
  }
}

export function connectSqliteStore(scope: WorkerScope): SqliteStore {
  return requestChannel<SqliteStore>(scope, STORE_REQUEST);
}
