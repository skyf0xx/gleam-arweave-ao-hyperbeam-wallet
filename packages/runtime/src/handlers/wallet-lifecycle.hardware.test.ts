import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addressFromOwner, airgapFingerprint, bytesToBase64Url, type JWKInterface, type StoragePort, type Wallet } from "@gleam/core";
import { Keyring } from "@gleam/core/signer";
import { WalletLifecycleHandler } from "./wallet-lifecycle";
import { createKeySession, HardwareWalletSigningError } from "./key-session";

/**
 * One store for every key, as the storage adapter routes `local:` and
 * `session:` keys by prefix: key-session reads the wallet list and the
 * session record this handler writes.
 */
const store = new Map<string, unknown>();

const keySession = createKeySession({
  sessionKeys: new Keyring(),
  storage: {
    async get<T>(key: string) {
      return store.has(key) ? (store.get(key) as T) : null;
    },
    async set<T>(key: string, value: T) {
      store.set(key, value);
    },
    async setMany(entries: Record<string, unknown>) {
      for (const [key, value] of Object.entries(entries)) store.set(key, value);
    },
    async remove(key: string) {
      store.delete(key);
    },
    watch() {
      return () => {};
    },
  },
});
const { getSigner } = keySession;

const storage: StoragePort = {
  async get<T>(key: string) {
    return store.has(key) ? (store.get(key) as T) : null;
  },
  async set<T>(key: string, value: T) {
    store.set(key, value);
  },
  async setMany(entries: Record<string, unknown>) {
    for (const [key, value] of Object.entries(entries)) store.set(key, value);
  },
  async remove(key: string) {
    store.delete(key);
  },
  watch() {
    return () => {};
  },
};

const PASSWORD = "correct horse battery staple";
/** Argon2id at its minimum, so tests don't pay the production KDF cost. */
const TEST_KDF = { kdfParams: { memoryKiB: 64, iterations: 1, parallelism: 1 } };
const XFP = "1a2b3c4d";

function modulus(bytes = 512, fill = 7): string {
  return bytesToBase64Url(new Uint8Array(bytes).fill(fill));
}

/**
 * A real RSA key: the keyring imports it through WebCrypto, and a stricter
 * OpenSSL build rejects a placeholder modulus that Node's default one lets
 * through. Generated once per file: 4096-bit keys are slow to make.
 */
async function generateTestJwk(): Promise<JWKInterface> {
  const pair = await crypto.subtle.generateKey(
    { name: "RSA-PSS", modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const { kty, e, n, d, p, q, dp, dq, qi } = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { kty: kty!, e: e!, n: n!, d, p, q, dp, dq, qi };
}

let testJwk: JWKInterface;

beforeAll(async () => {
  testJwk = await generateTestJwk();
});

function validJWK(): JWKInterface {
  return { ...testJwk };
}

let handler: WalletLifecycleHandler;

beforeEach(() => {
  store.clear();
  handler = new WalletLifecycleHandler(storage, keySession, TEST_KDF);
});

function addKeystone(fill = 7, name?: string) {
  return handler.addHardwareWallet({
    method: "keystone",
    publicKey: modulus(512, fill),
    device: { kind: "keystone", xfp: XFP },
    name,
  });
}

/** A phone in Airgap mode: a Keystone-type wallet whose xfp is its key's fingerprint. */
async function addAirgapWallet(fill = 9, name?: string) {
  const publicKey = modulus(512, fill);
  return handler.addHardwareWallet({
    method: "keystone",
    publicKey,
    device: { kind: "keystone", xfp: await airgapFingerprint(publicKey) },
    name,
  });
}

describe("WalletLifecycleHandler: addHardwareWallet", () => {
  it("adds a keyless wallet whose address is the SHA-256 of the modulus, and makes it active", async () => {
    const summary = await addKeystone();

    expect(summary).toMatchObject({
      method: "keystone",
      name: "Keystone 1",
      publicKey: modulus(),
      device: { kind: "keystone", xfp: XFP },
    });
    expect(summary.address).toBe(await addressFromOwner(modulus()));
    expect(summary).not.toHaveProperty("encryptedKeyfile");

    const stored = await storage.get<Wallet[]>("local:wallets");
    expect(stored?.[0]?.encryptedKeyfile).toBeNull();
    expect(await storage.get("local:activeWalletId")).toBe(summary.id);
  });

  it("numbers default names per device type and keeps a given name", async () => {
    await addKeystone(1);
    const second = await addKeystone(2);
    const ledger = await handler.addHardwareWallet({
      method: "ledger",
      publicKey: modulus(512, 3),
      device: { kind: "ledger", model: "nanoX" },
    });
    const named = await addKeystone(4, "Cold storage");

    expect(second.name).toBe("Keystone 2");
    expect(ledger.name).toBe("Ledger 1");
    expect(named.name).toBe("Cold storage");
  });

  it("names an air-gapped wallet apart from Keystones", async () => {
    await addKeystone(1);
    const first = await addAirgapWallet(2);
    const second = await addAirgapWallet(3);
    const keystone = await addKeystone(4);

    expect(first.name).toBe("Air-gapped wallet 1");
    expect(second.name).toBe("Air-gapped wallet 2");
    expect(keystone.name).toBe("Keystone 2");
  });

  it("rejects a public key that isn't 512 bytes", async () => {
    await expect(
      handler.addHardwareWallet({
        method: "keystone",
        publicKey: modulus(256),
        device: { kind: "keystone", xfp: XFP },
      }),
    ).rejects.toThrow(/256-byte public key/);
    expect(await storage.get("local:wallets")).toBeNull();
  });

  it("rejects device details that don't match the method", async () => {
    await expect(
      handler.addHardwareWallet({
        method: "ledger",
        publicKey: modulus(),
        device: { kind: "keystone", xfp: XFP },
      }),
    ).rejects.toThrow(/don't match/);
    await expect(
      handler.addHardwareWallet({
        method: "keystone",
        publicKey: modulus(),
        device: { kind: "keystone", xfp: "not-hex" },
      }),
    ).rejects.toThrow(/don't match/);
  });

  it("refuses an address that is already in the vault", async () => {
    const first = await addKeystone();
    await expect(addKeystone(7, "Again")).rejects.toThrow(`already in Gleam as "${first.name}"`);
    expect(await storage.get<Wallet[]>("local:wallets")).toHaveLength(1);
  });

  it("refuses to add to a locked vault that has a password", async () => {
    await handler.importWallet({ jwk: validJWK(), name: "Main", password: PASSWORD });
    await handler.lockWallet();

    await expect(addKeystone()).rejects.toThrow("Unlock Gleam before adding a hardware wallet.");
    await expect(addAirgapWallet()).rejects.toThrow("Unlock Gleam before adding a wallet.");
  });

  it("joins an unlocked session in a vault that has a password", async () => {
    const main = await handler.importWallet({ jwk: validJWK(), name: "Main", password: PASSWORD });
    const keystone = await addKeystone();

    const state = await handler.getState();
    expect(state.session?.unlockedWalletIds).toEqual([main.id, keystone.id]);
  });
});

describe("WalletLifecycleHandler: hardware wallets and the session", () => {
  it("a vault of only hardware wallets is unlocked without a password", async () => {
    const keystone = await addKeystone();

    const state = await handler.getState();
    expect(state.session?.unlockedWalletIds).toEqual([keystone.id]);
  });

  it("loadSession keeps a hardware wallet that has no cached key", async () => {
    const main = await handler.importWallet({ jwk: validJWK(), name: "Main", password: PASSWORD });
    const keystone = await addKeystone();
    await handler.lockWallet();
    await handler.unlockWallet({ password: PASSWORD });

    const state = await handler.getState();
    expect(state.session?.unlockedWalletIds).toEqual([main.id, keystone.id]);
    expect(await storage.get("session:key:" + keystone.id)).toBeNull();
  });

  it("locking a vault that has a password locks its hardware wallets too", async () => {
    await handler.importWallet({ jwk: validJWK(), name: "Main", password: PASSWORD });
    await addKeystone();
    await handler.lockWallet();

    expect((await handler.getState()).session).toBeNull();
  });

  it("unlockWallet succeeds when the vault holds only hardware wallets", async () => {
    const keystone = await addKeystone();
    await handler.lockWallet();

    const result = await handler.unlockWallet({ password: "anything" });
    expect(result.unlockedWalletIds).toEqual([keystone.id]);
  });

  it("unlockWallet still rejects a wrong password when a keyfile wallet exists", async () => {
    await handler.importWallet({ jwk: validJWK(), name: "Main", password: PASSWORD });
    await addKeystone();
    await handler.lockWallet();

    await expect(handler.unlockWallet({ password: "wrong password entirely" })).rejects.toThrow(
      /didn't work/,
    );
  });

  it("deleting the last keyfile wallet leaves the hardware wallets unlocked", async () => {
    const main = await handler.importWallet({ jwk: validJWK(), name: "Main", password: PASSWORD });
    const keystone = await addKeystone();
    await handler.deleteWallet({ walletId: main.id });

    expect((await handler.getState()).session?.unlockedWalletIds).toEqual([keystone.id]);
  });

  it("adding the first keyfile wallet to a hardware-only vault keeps it unlocked and sets the vault password", async () => {
    const keystone = await addKeystone();
    const created = await handler.createWallet({ name: "Main", password: PASSWORD });

    let state = await handler.getState();
    expect(new Set(state.session?.unlockedWalletIds)).toEqual(new Set([created.id, keystone.id]));
    expect(await getSigner(created.id)).not.toBeNull();

    await expect(
      handler.importWallet({ jwk: validJWK(), name: "Other", password: "a different long password" }),
    ).rejects.toThrow(/didn't work/);
    const imported = await handler.importWallet({ jwk: validJWK(), name: "Second", password: PASSWORD });

    state = await handler.getState();
    expect(new Set(state.session?.unlockedWalletIds)).toEqual(new Set([created.id, imported.id, keystone.id]));
    expect(await getSigner(created.id)).not.toBeNull();
    expect(await getSigner(imported.id)).not.toBeNull();

    await handler.lockWallet();
    expect((await handler.getState()).session).toBeNull();
  }, 60_000);

  it("re-importing a keyfile into a hardware-only session expired by auto-lock keeps it unlocked", async () => {
    const keystone = await addKeystone();
    await handler.setLockSettings({ autoLockTimeout: "immediate" });
    const session = await storage.get<Record<string, unknown>>("session:unlockedSession");
    await storage.set("session:unlockedSession", { ...session, lastActivityAt: 0 });

    const imported = await handler.importWallet({ jwk: validJWK(), name: "Main", password: PASSWORD });

    const state = await handler.getState();
    expect(new Set(state.session?.unlockedWalletIds)).toEqual(new Set([imported.id, keystone.id]));
    expect(await getSigner(imported.id)).not.toBeNull();
  });
});

describe("WalletLifecycleHandler: stored hardware records", () => {
  function storedLedger(overrides: Record<string, unknown>) {
    return {
      id: "ledger-1",
      address: "addr",
      name: "Ledger",
      method: "ledger",
      publicKey: modulus(),
      createdAt: 0,
      updatedAt: 0,
      encryptedKeyfile: null,
      backupConfirmedAt: null,
      device: { kind: "ledger" },
      ...overrides,
    };
  }

  async function storedIds(record: Record<string, unknown>) {
    await storage.set("local:wallets", [record]);
    return (await handler.getState()).wallets.map((wallet) => wallet.id);
  }

  it("keeps a well-formed hardware record", async () => {
    expect(await storedIds(storedLedger({}))).toEqual(["ledger-1"]);
  });

  it("drops a hardware record with no device", async () => {
    expect(await storedIds(storedLedger({ device: undefined }))).toEqual([]);
  });

  it("drops a hardware record whose device is a different kind", async () => {
    expect(await storedIds(storedLedger({ device: { kind: "keystone", xfp: XFP } }))).toEqual([]);
  });

  it("drops a hardware record that carries a keyfile", async () => {
    expect(await storedIds(storedLedger({ encryptedKeyfile: { ciphertext: "x" } }))).toEqual([]);
  });

  it("drops a keyfile record that carries a device", async () => {
    expect(await storedIds(storedLedger({ method: "jwk", encryptedKeyfile: { ciphertext: "x" } }))).toEqual([]);
  });
});

describe("WalletLifecycleHandler: hardware wallets have no key", () => {
  it("downloadKeyfile refuses a hardware wallet", async () => {
    const keystone = await addKeystone();
    const saveFile = vi.fn();
    const withDownloads = new WalletLifecycleHandler(storage, keySession, { ...TEST_KDF, downloads: { isAllowed: async () => true, ensureAllowed: async () => true, saveFile } });
    await expect(withDownloads.downloadKeyfile({ walletId: keystone.id, password: PASSWORD })).rejects.toThrow(
      /stays on its device/,
    );
    expect(saveFile).not.toHaveBeenCalled();
  });

  it("importing a keyfile for a hardware wallet's address is refused", async () => {
    const jwk = validJWK();
    // The test JWK's modulus isn't 512 bytes, so point a stored hardware
    // record at its address directly.
    const keystone = await addKeystone();
    const stored = (await storage.get<Wallet[]>("local:wallets"))!;
    stored[0] = { ...stored[0]!, address: await addressFromOwner(jwk.n) };
    await storage.set("local:wallets", stored);

    await expect(handler.importWallet({ jwk, name: "Main", password: PASSWORD })).rejects.toThrow(
      `hardware wallet "${keystone.name}"`,
    );
  });

  it("importing a keyfile for an air-gapped wallet's address names it without calling it hardware", async () => {
    const jwk = validJWK();
    const airgap = await addAirgapWallet();
    const stored = (await storage.get<Wallet[]>("local:wallets"))!;
    stored[0] = { ...stored[0]!, address: await addressFromOwner(jwk.n) };
    await storage.set("local:wallets", stored);

    await expect(handler.importWallet({ jwk, name: "Main", password: PASSWORD })).rejects.toThrow(
      `This address is already added as "${airgap.name}".`,
    );
  });

  it("the signing-key lookup throws the hardware error, not 'locked'", async () => {
    const keystone = await addKeystone();
    await expect(getSigner(keystone.id)).rejects.toBeInstanceOf(HardwareWalletSigningError);
    await expect(getSigner(keystone.id)).rejects.toThrow(/signs on its device/);
  });
});
