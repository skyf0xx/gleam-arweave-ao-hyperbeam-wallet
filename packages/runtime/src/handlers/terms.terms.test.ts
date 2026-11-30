import { describe, expect, it } from "vitest";
import { TERMS_VERSION, type StoragePort } from "@gleam/core";
import { TERMS_ACCEPTANCE_KEY, TermsHandler } from "./terms";

function storageWith(initial: Record<string, unknown> = {}): StoragePort & { store: Map<string, unknown> } {
  const store = new Map(Object.entries(initial));
  return {
    store,
    async get<T>(key: string) {
      return store.has(key) ? (store.get(key) as T) : null;
    },
    async set(key: string, value: unknown) {
      store.set(key, value);
    },
    async remove(key: string) {
      store.delete(key);
    },
    watch: () => () => {},
  } as unknown as StoragePort & { store: Map<string, unknown> };
}

describe("TermsHandler", () => {
  it("asks a device that has never agreed", async () => {
    expect(await new TermsHandler({ storage: storageWith() }).isAccepted()).toBe(false);
  });

  it("records the current version and the time on agreement", async () => {
    const storage = storageWith();
    const terms = new TermsHandler({ storage, now: () => 1234 });
    await terms.accept();
    expect(storage.store.get(TERMS_ACCEPTANCE_KEY)).toEqual({ version: TERMS_VERSION, acceptedAt: 1234 });
    expect(await terms.isAccepted()).toBe(true);
  });

  it("asks again after the terms version goes up", async () => {
    const storage = storageWith({ [TERMS_ACCEPTANCE_KEY]: { version: TERMS_VERSION - 1, acceptedAt: 1 } });
    expect(await new TermsHandler({ storage }).isAccepted()).toBe(false);
  });

  it("asks again when the stored record is malformed", async () => {
    const storage = storageWith({ [TERMS_ACCEPTANCE_KEY]: { version: "1", acceptedAt: 1 } });
    expect(await new TermsHandler({ storage }).isAccepted()).toBe(false);
  });
});
