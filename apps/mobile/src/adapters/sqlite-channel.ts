export type StoredRow = [key: string, json: string];

/** Capacitor plugins need the page's bridge, and a worker lacks it. The database is opened on the UI thread. */
export interface SqliteStore {
    load(): Promise<StoredRow[]>;
  /** Applies `puts` and `deletes` in one transaction. Either all of them apply or none. */
  write(puts: StoredRow[], deletes: string[]): Promise<void>;
}

export const STORE_REQUEST = "gleam:sqlite-store";
