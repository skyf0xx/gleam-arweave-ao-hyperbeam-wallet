import { beforeAll, describe, expect, it } from "vitest";
import { bytesToBase64, bytesToBase64Url, decodeBackupFile, encodeBackupFile, newBackupId, type Wallet } from "@gleam/core";
import { Keyring } from "@gleam/core/signer";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { InMemoryCloudAccount, InMemoryCloudFile, InMemoryStorage, InMemoryTimer } from "../../testing";
import { registerBackupSync } from "../backup-sync";
import { AIRGAP_MODE_KEY, BACKUP_KEY, BACKUP_STATE_KEY, CONTACTS_KEY, WALLETS_KEY } from "../storage-keys";
import { BackupHandler, PULL_EVERY_MS } from "./backup";
import { ContactsHandler } from "./contacts";
import { createKeySession, type KeySession } from "./key-session";
import { PasskeyHandler } from "./passkey";
import { WalletLifecycleHandler } from "./wallet-lifecycle";

const PASSWORD = "correct horse battery staple 42";
const TEST_KDF = { kdfParams: { memoryKiB: 64, iterations: 1, parallelism: 1 } };
const ADDRESS = "a".repeat(43);

interface Device {
  storage: InMemoryStorage;
  keySession: KeySession;
  lifecycle: WalletLifecycleHandler;
  backup: BackupHandler;
  cloud: InMemoryCloudFile;
  clock: { now: number };
}

function device(account: InMemoryCloudAccount, seed: Record<string, unknown> = {}): Device {
  const storage = new InMemoryStorage();
  for (const [key, value] of Object.entries(seed)) storage.entries.set(key, structuredClone(value));
  const sessionKeys = new Keyring();
  const keySession = createKeySession({ sessionKeys, storage });
  const lifecycle = new WalletLifecycleHandler(storage, keySession, TEST_KDF);
  const cloud = new InMemoryCloudFile(account);
  const clock = { now: 1_700_000_000_000 };
  const backup = new BackupHandler({
    storage,
    sessionKeys,
    cloudFile: cloud,
    vault: lifecycle,
    session: keySession,
    lock: () => lifecycle.lockWallet(),
    now: () => (clock.now += 1_000),
  });
  return { storage, keySession, lifecycle, backup, cloud, clock };
}

function walletsOf(target: Device): Wallet[] {
  return (target.storage.entries.get(WALLETS_KEY) as Wallet[] | undefined) ?? [];
}

function names(target: Device): string[] {
  return walletsOf(target).map((wallet) => wallet.name).sort();
}

/** A vault with two keyfile wallets, made once: generating RSA-4096 keys is the slow part. */
let vault: Record<string, unknown>;
/** A vault under the same password holding one other keyfile wallet. */
let otherVault: Record<string, unknown>;

beforeAll(async () => {
  const first = device(new InMemoryCloudAccount());
  await first.lifecycle.createWallet({ name: "Main", password: PASSWORD });
  await first.lifecycle.createWallet({ name: "Savings", password: PASSWORD });
  await first.lifecycle.addWatchWallet({ address: ADDRESS, name: "Watched" });
  await new ContactsHandler(first.storage).saveContact({ address: "c".repeat(43), name: "Ada" });
  vault = Object.fromEntries([...first.storage.entries].filter(([key]) => key.startsWith("local:")));

  const second = device(new InMemoryCloudAccount());
  await second.lifecycle.createWallet({ name: "Travel", password: PASSWORD });
  otherVault = Object.fromEntries([...second.storage.entries].filter(([key]) => key.startsWith("local:")));
}, 120_000);

async function unlocked(account: InMemoryCloudAccount, seed = vault): Promise<Device> {
  const target = device(account, seed);
  await target.lifecycle.unlockWallet({ password: PASSWORD });
  return target;
}

async function backedUp(account = new InMemoryCloudAccount()): Promise<Device> {
  const target = await unlocked(account);
  await target.backup.setUp({ password: PASSWORD });
  return target;
}

describe("BackupHandler: set up", () => {
  it("is off until set up, and names where a backup can go", async () => {
    const target = await unlocked(new InMemoryCloudAccount());
    expect(await target.backup.status()).toEqual({ provider: "google", enabled: false, lastBackupAt: null, problem: null });
  });

  it("writes the first file and reports when", async () => {
    const target = await backedUp();
    const status = await target.backup.status();
    expect(status).toMatchObject({ enabled: true, problem: null });
    expect(status.lastBackupAt).toBeGreaterThan(0);
    expect(target.cloud.account.writes).toBe(1);
  });

  it("puts nothing readable in the account", async () => {
    const target = await backedUp();
    const text = new TextDecoder().decode(target.cloud.account.file!.bytes);
    for (const wallet of walletsOf(target)) {
      expect(text).not.toContain(wallet.address);
      // Quoted as JSON, since a short bare name turns up in random base64 now and then.
      expect(text).not.toContain(JSON.stringify(wallet.name));
    }
    expect(text).not.toContain('"Ada"');
  });

  it("refuses a password that doesn't open the vault, before signing in", async () => {
    const target = await unlocked(new InMemoryCloudAccount());
    await expect(target.backup.setUp({ password: "not the password 99" })).rejects.toThrow(userErrorMessage("vaultPasswordFailed"));
    expect(target.cloud.account.file).toBeNull();
    expect(target.storage.entries.has(BACKUP_KEY)).toBe(false);
  });

  it("stays off when the sign-in is not completed", async () => {
    const account = new InMemoryCloudAccount();
    account.signedIn = false;
    account.allowsSignIn = false;
    const target = await unlocked(account);
    await expect(target.backup.setUp({ password: PASSWORD })).rejects.toThrow(userErrorMessage("backupSignInNeeded"));
    expect((await target.backup.status()).enabled).toBe(false);
  });

  it("is unavailable on a shell with nowhere to keep a backup", async () => {
    const { storage, lifecycle, keySession } = await unlocked(new InMemoryCloudAccount());
    const backup = new BackupHandler({ storage, sessionKeys: new Keyring(), cloudFile: undefined, vault: lifecycle, session: keySession, lock: () => lifecycle.lockWallet() });
    expect((await backup.status()).provider).toBeNull();
    await expect(backup.setUp({ password: PASSWORD })).rejects.toThrow(userErrorMessage("backupUnavailable"));
  });

  it("wraps the backup key at the current cost when the stored envelope is weaker", async () => {
    // A wallet created under the weakest valid cost (the validation floor):
    // the backup key must not inherit those params, or a stolen backup
    // file would be far cheaper to attack offline than the wallet itself.
    const storage = new InMemoryStorage();
    const sessionKeys = new Keyring();
    const keySession = createKeySession({ sessionKeys, storage });
    const lifecycle = new WalletLifecycleHandler(storage, keySession, {
      kdfParams: { memoryKiB: 8, iterations: 1, parallelism: 1 },
    });
    const backup = new BackupHandler({
      storage,
      sessionKeys,
      cloudFile: new InMemoryCloudFile(new InMemoryCloudAccount()),
      vault: lifecycle,
      session: keySession,
      lock: () => lifecycle.lockWallet(),
      now: () => 1_700_000_000_000,
    });
    await lifecycle.createWallet({ name: "Main", password: PASSWORD });
    await lifecycle.unlockWallet({ password: PASSWORD });
    await backup.setUp({ password: PASSWORD });
    const stored = storage.entries.get(BACKUP_KEY) as {
      wrapped: { memoryKiB: number; iterations: number; parallelism: number; salt: string };
    };
    expect(stored.wrapped).toMatchObject({ memoryKiB: 65_536, iterations: 5, parallelism: 1 });
    const wallet = walletsOf({ storage } as Device)[0]!;
    expect(stored.wrapped.salt).not.toBe(wallet.encryptedKeyfile!.salt);
  });

  it("still reuses a current envelope's salt and params", async () => {
    // The single-derivation benefit must survive the floor: a wallet at
    // the current cost keeps sharing one key derivation with the backup.
    const storage = new InMemoryStorage();
    const sessionKeys = new Keyring();
    const keySession = createKeySession({ sessionKeys, storage });
    const lifecycle = new WalletLifecycleHandler(storage, keySession);
    const backup = new BackupHandler({
      storage,
      sessionKeys,
      cloudFile: new InMemoryCloudFile(new InMemoryCloudAccount()),
      vault: lifecycle,
      session: keySession,
      lock: () => lifecycle.lockWallet(),
      now: () => 1_700_000_000_000,
    });
    await lifecycle.createWallet({ name: "Main", password: PASSWORD });
    await lifecycle.unlockWallet({ password: PASSWORD });
    await backup.setUp({ password: PASSWORD });
    const stored = storage.entries.get(BACKUP_KEY) as {
      wrapped: { memoryKiB: number; iterations: number; parallelism: number; salt: string };
    };
    const wallet = walletsOf({ storage } as Device)[0]!;
    expect(stored.wrapped).toMatchObject({ memoryKiB: 65_536, iterations: 5, parallelism: 1 });
    expect(stored.wrapped.salt).toBe(wallet.encryptedKeyfile!.salt);
  });
});

describe("BackupHandler: keeping up to date", () => {
  it("writes a change on the next sync, and nothing when there is none", async () => {
    const target = await backedUp();
    await target.backup.sync();
    expect(target.cloud.account.writes).toBe(1);

    await target.lifecycle.renameWallet({ walletId: walletsOf(target)[0]!.id, name: "Renamed" });
    await target.backup.markChanged();
    await target.backup.sync();
    expect(target.cloud.account.writes).toBe(2);
  });

  it("holds a change made while locked for the unlock that follows", async () => {
    const target = await backedUp();
    await target.lifecycle.lockWallet();
    await target.backup.markChanged();
    await target.backup.sync();
    expect(target.cloud.account.writes).toBe(1);

    await target.lifecycle.unlockWallet({ password: PASSWORD });
    await target.backup.sync();
    expect(target.cloud.account.writes).toBe(2);
  });

  it("stops at a sign-in it can't make without UI, until the person signs in", async () => {
    const target = await backedUp();
    target.cloud.account.signedIn = false;
    await target.backup.markChanged();
    await target.backup.sync();
    expect((await target.backup.status()).problem).toBe("signIn");
    await target.backup.sync();
    expect(target.cloud.account.writes).toBe(1);

    expect((await target.backup.syncNow()).problem).toBeNull();
    expect(target.cloud.account.writes).toBe(2);
  });

  it("reports a file removed from the account's side, and makes it again when asked", async () => {
    const target = await backedUp();
    target.cloud.account.file = null;
    await target.backup.markChanged();
    await target.backup.sync();
    expect((await target.backup.status()).problem).toBe("missing");
    expect(target.cloud.account.file).toBeNull();

    expect((await target.backup.syncNow()).problem).toBeNull();
    expect(target.cloud.account.file).not.toBeNull();
  });

  it("keeps a change that lands during a write for the next one", async () => {
    const target = await backedUp();
    await target.backup.markChanged();
    const write = target.cloud.write.bind(target.cloud);
    target.cloud.write = async (bytes) => {
      await target.backup.markChanged();
      await write(bytes);
    };
    await target.backup.sync();
    await target.backup.sync();
    expect(target.cloud.account.writes).toBe(3);
  });

  it("debounces changes to what the backup holds, and ignores the rest", async () => {
    const target = await backedUp();
    const timer = new InMemoryTimer();
    const scheduled: Array<() => void> = [];
    registerBackupSync(target.storage, timer, target.backup, { schedule: (run) => scheduled.push(run), cancel: () => {} });

    await target.storage.set("local:grants", []);
    expect(scheduled).toHaveLength(0);

    await new ContactsHandler(target.storage).saveContact({ address: "d".repeat(43), name: "Grace" });
    expect(scheduled).toHaveLength(1);
    scheduled[0]!();
    await expect.poll(() => target.cloud.account.writes).toBe(2);
  });
});

describe("BackupHandler: airgap mode", () => {
  it("stops writing while the mode is on, and catches up once it is off", async () => {
    const target = await backedUp();
    await target.storage.set(AIRGAP_MODE_KEY, { enabled: true });
    await target.lifecycle.renameWallet({ walletId: walletsOf(target)[0]!.id, name: "Renamed" });
    await target.backup.markChanged();
    await target.backup.sync({ pull: true });
    await expect(target.backup.syncNow()).rejects.toThrow(userErrorMessage("backupUnavailable"));
    expect(target.cloud.account.writes).toBe(1);

    await target.storage.set(AIRGAP_MODE_KEY, { enabled: false });
    await target.backup.sync();
    expect(target.cloud.account.writes).toBe(2);
  });

  it("uploads nothing when the mode turns on during a write", async () => {
    const target = await backedUp();
    await target.lifecycle.renameWallet({ walletId: walletsOf(target)[0]!.id, name: "Renamed" });
    await target.backup.markChanged();
    const read = target.cloud.read.bind(target.cloud);
    target.cloud.read = async () => {
      const file = await read();
      await target.storage.set(AIRGAP_MODE_KEY, { enabled: true });
      return file;
    };

    await target.backup.sync();
    expect(target.cloud.account.writes).toBe(1);
  });

  it("refuses to set up before signing in", async () => {
    const account = new InMemoryCloudAccount();
    account.signedIn = false;
    const target = await unlocked(account);
    await target.storage.set(AIRGAP_MODE_KEY, { enabled: true });
    await expect(target.backup.setUp({ password: PASSWORD })).rejects.toThrow(userErrorMessage("backupUnavailable"));
    expect(account.signedIn).toBe(false);
    expect(account.file).toBeNull();
  });
});

describe("BackupHandler: restore", () => {
  it("brings the vault back on a fresh install and unlocks it", async () => {
    const original = await backedUp();
    const fresh = device(original.cloud.account);

    expect(await fresh.backup.find()).toEqual({ found: true, passkeys: [] });
    const { unlockedWalletIds } = await fresh.backup.restore({ password: PASSWORD });

    expect(walletsOf(fresh)).toEqual(walletsOf(original));
    expect(fresh.storage.entries.get(CONTACTS_KEY)).toEqual(original.storage.entries.get(CONTACTS_KEY));
    expect((await fresh.lifecycle.getState()).activeWalletId).toBe((await original.lifecycle.getState()).activeWalletId);
    expect(unlockedWalletIds).toHaveLength(3);
    const signer = await fresh.keySession.getSigner(walletsOf(fresh).find((wallet) => wallet.method === "jwk")!.id);
    expect(signer).not.toBeNull();
    expect((await fresh.backup.status()).enabled).toBe(true);
  });

  it("refuses a wrong password and leaves the vault empty", async () => {
    const original = await backedUp();
    const fresh = device(original.cloud.account);
    await expect(fresh.backup.restore({ password: "not the password 99" })).rejects.toThrow(userErrorMessage("backupWrongPassword"));
    expect([...fresh.storage.entries.keys()]).toEqual([]);
  });

  it("refuses an altered file and leaves the vault empty", async () => {
    const original = await backedUp();
    const { bytes } = original.cloud.account.file!;
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { body: string };
    parsed.body = `${parsed.body.slice(0, 40)}${parsed.body[40] === "A" ? "B" : "A"}${parsed.body.slice(41)}`;
    original.cloud.account.file!.bytes = new TextEncoder().encode(JSON.stringify(parsed));

    const fresh = device(original.cloud.account);
    await expect(fresh.backup.restore({ password: PASSWORD })).rejects.toThrow(userErrorMessage("backupFileCorrupt"));
    expect([...fresh.storage.entries.keys()]).toEqual([]);
  });

  it("refuses a header moved onto another write's body", async () => {
    const original = await backedUp();
    const parsed = JSON.parse(new TextDecoder().decode(original.cloud.account.file!.bytes)) as { updatedAt: number };
    parsed.updatedAt += 1;
    original.cloud.account.file!.bytes = new TextEncoder().encode(JSON.stringify(parsed));

    const fresh = device(original.cloud.account);
    await expect(fresh.backup.restore({ password: PASSWORD })).rejects.toThrow(userErrorMessage("backupFileCorrupt"));
  });

  it("reports an account with no backup", async () => {
    const fresh = device(new InMemoryCloudAccount());
    expect(await fresh.backup.find()).toEqual({ found: false, passkeys: [] });
    await expect(fresh.backup.restore({ password: PASSWORD })).rejects.toThrow(userErrorMessage("backupFileMissing"));
  });

  it("never restores over a wallet added while it ran", async () => {
    const original = await backedUp();
    const fresh = device(original.cloud.account);
    original.cloud.account.beforeRead = async () => {
      await fresh.lifecycle.addWatchWallet({ address: "d".repeat(43), name: "New" });
    };
    await expect(fresh.backup.restore({ password: PASSWORD })).rejects.toThrow();
    expect(names(fresh)).toEqual(["New"]);
  });

  it("never restores over a vault that has wallets", async () => {
    const original = await backedUp();
    const occupied = await unlocked(original.cloud.account, otherVault);
    await expect(occupied.backup.restore({ password: PASSWORD })).rejects.toThrow();
    expect(names(occupied)).toEqual(["Travel"]);
  });
});

describe("BackupHandler: two devices", () => {
  it("joins the account's backup and keeps both devices' wallets through every write", async () => {
    const first = await backedUp();
    const second = await unlocked(first.cloud.account, otherVault);
    await second.backup.setUp({ password: PASSWORD });
    expect(decodeBackupFile(first.cloud.account.file!.bytes)!.header.backupId).toBe(
      (first.storage.entries.get(BACKUP_KEY) as { backupId: string }).backupId,
    );

    // Each device writes twice in a row: neither write may drop the other's wallets.
    for (const target of [first, first, second, second]) {
      await target.backup.markChanged();
      await target.backup.sync();
      const fresh = device(first.cloud.account);
      await fresh.backup.restore({ password: PASSWORD });
      expect(names(fresh)).toEqual(["Main", "Savings", "Travel", "Watched"]);
      // The restore wrote the file alone; put both devices' copies back.
      for (const again of [first, second]) {
        await again.backup.markChanged();
        await again.backup.sync();
      }
    }
  });

  it("writes again when another device's write replaces its copy", async () => {
    const first = await backedUp();
    const second = await unlocked(first.cloud.account, otherVault);
    await second.backup.setUp({ password: PASSWORD });
    await new ContactsHandler(second.storage).saveContact({ address: "f".repeat(43), name: "Kai" });
    await second.backup.markChanged();
    // The first device wrote from the file as it was before this write.
    first.cloud.account.afterWrite = (replaced) => {
      first.cloud.account.file = replaced;
    };
    const writes = first.cloud.account.writes;
    await second.backup.sync();
    expect(first.cloud.account.writes).toBe(writes + 2);

    const fresh = device(first.cloud.account);
    await fresh.backup.restore({ password: PASSWORD });
    expect(fresh.storage.entries.get(CONTACTS_KEY)).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Kai" })]));
  });

  it("stops after a few tries and keeps the change for the next sync", async () => {
    const target = await backedUp();
    const account = target.cloud.account;
    const replace = (replaced: typeof account.file) => {
      account.file = replaced;
      account.afterWrite = replace;
    };
    account.afterWrite = replace;
    await target.backup.markChanged();
    const writes = account.writes;
    await target.backup.sync();
    expect(account.writes).toBe(writes + 3);
    expect((target.storage.entries.get(BACKUP_STATE_KEY) as { dirtyAt: number | null }).dirtyAt).not.toBeNull();
    account.afterWrite = null;
  });

  it("drops a deleted wallet from the backup once no device has it", async () => {
    const target = await backedUp();
    const savings = walletsOf(target).find((wallet) => wallet.name === "Savings")!;
    await target.lifecycle.deleteWallet({ walletId: savings.id });
    await target.backup.markChanged();
    await target.backup.sync();

    const fresh = device(target.cloud.account);
    await fresh.backup.restore({ password: PASSWORD });
    expect(names(fresh)).toEqual(["Main", "Watched"]);
  });
});

describe("BackupHandler: another vault's backup", () => {
  /** A backup this vault's password can't open: its key is bound to another backup id. */
  async function foreignFile(): Promise<Uint8Array<ArrayBuffer>> {
    const other = await backedUp();
    const file = decodeBackupFile(other.cloud.account.file!.bytes)!;
    return new Uint8Array(encodeBackupFile({ ...file, header: { ...file.header, backupId: newBackupId() } }));
  }

  it("refuses to set up over it, and leaves it in the account", async () => {
    const account = new InMemoryCloudAccount();
    const bytes = await foreignFile();
    account.file = { bytes, updatedAt: 1 };
    const target = await unlocked(account, otherVault);
    await expect(target.backup.setUp({ password: PASSWORD })).rejects.toThrow(userErrorMessage("backupOtherPassword"));
    expect(account.file?.bytes).toEqual(bytes);
    expect(target.storage.entries.has(BACKUP_KEY)).toBe(false);
  });

  it("stops syncing when it takes this backup's place, and never writes over it", async () => {
    const target = await backedUp();
    const bytes = await foreignFile();
    target.cloud.account.file = { bytes, updatedAt: 1 };
    await target.backup.markChanged();
    await target.backup.sync();
    expect((await target.backup.status()).problem).toBe("otherPassword");
    await expect(target.backup.syncNow()).rejects.toThrow(userErrorMessage("backupOtherPassword"));
    expect(target.cloud.account.file?.bytes).toEqual(bytes);
  });
});

describe("BackupHandler: delete", () => {
  it("deletes the file, ends access and forgets the key", async () => {
    const target = await backedUp();
    expect(await target.backup.deleteBackup()).toEqual({ provider: "google", enabled: false, lastBackupAt: null, problem: null });
    expect(target.cloud.account.file).toBeNull();
    expect(target.cloud.account.revoked).toBe(1);
    expect(target.storage.entries.has(BACKUP_KEY)).toBe(false);
    expect(target.storage.entries.has(BACKUP_STATE_KEY)).toBe(false);

    await target.backup.markChanged();
    await target.backup.sync();
    expect(target.cloud.account.file).toBeNull();
  });
});

describe("BackupHandler: stop syncing", () => {
  it("stops this device alone and leaves the file and the sign-in for the others", async () => {
    const { first, second } = await (async () => {
      const first = await backedUp();
      const second = await unlocked(first.cloud.account, otherVault);
      await second.backup.setUp({ password: PASSWORD });
      return { first, second };
    })();
    const file = first.cloud.account.file;
    expect(await first.backup.stopSyncing()).toEqual({ provider: "google", enabled: false, lastBackupAt: null, problem: null });
    expect(first.cloud.account.file).toBe(file);
    expect(first.cloud.account.revoked).toBe(0);
    expect(first.storage.entries.has(BACKUP_KEY)).toBe(false);

    await first.backup.markChanged();
    await first.backup.sync({ pull: true });
    expect(first.cloud.account.file).toBe(file);

    await second.backup.markChanged();
    await second.backup.sync();
    expect((await second.backup.status()).problem).toBeNull();
  });
});

describe("vault reset", () => {
  it("turns backup off on this device and leaves the file in the account", async () => {
    const target = await backedUp();
    await target.lifecycle.resetAllWallets();
    expect((await target.backup.status()).enabled).toBe(false);
    expect(target.cloud.account.file).not.toBeNull();
  });
});

describe("BackupHandler: restore with a passkey", () => {
  const CREDENTIAL = "credential-1";
  const SALT = "salt-1";
  const prf = (fill: number) => bytesToBase64Url(new Uint8Array(32).fill(fill));

  async function withPasskey(): Promise<Device> {
    const target = await unlocked(new InMemoryCloudAccount());
    await new PasskeyHandler(target.storage, target.lifecycle).enrollPasskey({
      password: PASSWORD,
      credentialId: CREDENTIAL,
      prfSalt: SALT,
      prfOutput: prf(7),
    });
    await target.backup.setUp({ password: PASSWORD });
    return target;
  }

  it("lists the passkey in the clear header, without the vault data", async () => {
    const original = await withPasskey();
    const file = decodeBackupFile(original.cloud.account.file!.bytes)!;
    expect(file.header.passkeys).toEqual([expect.objectContaining({ credentialId: CREDENTIAL, prfSalt: SALT })]);
    expect(await device(original.cloud.account).backup.find()).toEqual({ found: true, passkeys: [{ credentialId: CREDENTIAL, prfSalt: SALT }] });
  });

  it("restores and unlocks with the passkey's answer alone", async () => {
    const original = await withPasskey();
    const fresh = device(original.cloud.account);
    const { unlockedWalletIds } = await fresh.backup.restore({ credentialId: CREDENTIAL, prfOutput: prf(7) });
    expect(walletsOf(fresh)).toEqual(walletsOf(original));
    expect(unlockedWalletIds).toHaveLength(3);
  });

  it("refuses another passkey's answer and leaves the vault empty", async () => {
    const original = await withPasskey();
    const fresh = device(original.cloud.account);
    await expect(fresh.backup.restore({ credentialId: CREDENTIAL, prfOutput: prf(8) })).rejects.toThrow(userErrorMessage("passkeyFailed"));
    await expect(fresh.backup.restore({ credentialId: "unknown", prfOutput: prf(7) })).rejects.toThrow(userErrorMessage("passkeyWrongCredential"));
    expect([...fresh.storage.entries.keys()]).toEqual([]);
  });

  it("says the passkey failed when its password no longer opens the backup key", async () => {
    const original = await withPasskey();
    // A key wrapped under another derivation, as after a password change on another install.
    const parsed = JSON.parse(new TextDecoder().decode(original.cloud.account.file!.bytes)) as { wrapped: { salt: string } };
    parsed.wrapped.salt = bytesToBase64(new Uint8Array(16).fill(9));
    original.cloud.account.file!.bytes = new TextEncoder().encode(JSON.stringify(parsed));

    const fresh = device(original.cloud.account);
    await expect(fresh.backup.restore({ credentialId: CREDENTIAL, prfOutput: prf(7) })).rejects.toThrow(userErrorMessage("passkeyFailed"));
    expect([...fresh.storage.entries.keys()]).toEqual([]);
  });
});

describe("BackupHandler: sync between devices", () => {
  /** Two installs sharing one backup: `first` holds Main, Savings, Watched and Ada; `second` joined with Travel. */
  async function pair(): Promise<{ first: Device; second: Device }> {
    const first = await backedUp();
    const second = await unlocked(first.cloud.account, otherVault);
    await second.backup.setUp({ password: PASSWORD });
    return { first, second };
  }

  it("pulls the other device's wallets and contacts when joining and on unlock", async () => {
    const { first, second } = await pair();
    expect(names(second)).toEqual(["Main", "Savings", "Travel", "Watched"]);
    expect(second.storage.entries.get(CONTACTS_KEY)).toEqual(first.storage.entries.get(CONTACTS_KEY));

    await first.backup.sync({ pull: true });
    expect(names(first)).toEqual(["Main", "Savings", "Travel", "Watched"]);
  });

  it("leaves this device's settings and active wallet as they are", async () => {
    const { first, second } = await pair();
    const active = first.storage.entries.get("local:activeWalletId");
    await second.storage.set("local:themeSettings", { theme: "dark" });
    await second.backup.markChanged();
    await second.backup.sync();
    await first.backup.sync({ pull: true });
    expect(first.storage.entries.get("local:themeSettings")).toBeUndefined();
    expect(first.storage.entries.get("local:activeWalletId")).toBe(active);
  });

  it("locks after a pull adds a keyfile wallet, and the next unlock can sign with it", async () => {
    const { first } = await pair();
    const writes = first.cloud.account.writes;
    await first.backup.sync({ pull: true });
    expect(await first.keySession.isVaultLocked()).toBe(true);
    // The write sealed with the backup key before the lock dropped it.
    expect(first.cloud.account.writes).toBe(writes + 1);

    await first.lifecycle.unlockWallet({ password: PASSWORD });
    const travel = walletsOf(first).find((wallet) => wallet.name === "Travel")!;
    expect(await first.keySession.getSigner(travel.id)).not.toBeNull();
  });

  it("stays unlocked when joining pulls keyfile wallets, with their keys loaded", async () => {
    const { second } = await pair();
    expect(await second.keySession.isVaultLocked()).toBe(false);
    const main = walletsOf(second).find((wallet) => wallet.name === "Main")!;
    expect(await second.keySession.getSigner(main.id)).not.toBeNull();
  });

  it("stays locked when a lock lands during the joining write", async () => {
    const first = await backedUp();
    const second = await unlocked(first.cloud.account, otherVault);

    // The lock lands while the joining write uploads, after the pull merged the other install's keyfile wallets.
    let lockedDuringWrite = false;
    const write = second.cloud.write.bind(second.cloud);
    second.cloud.write = async (bytes) => {
      await write(bytes);
      await second.lifecycle.lockWallet();
      lockedDuringWrite = await second.keySession.isVaultLocked();
    };

    await second.backup.setUp({ password: PASSWORD });

    expect(lockedDuringWrite).toBe(true);
    expect(await second.keySession.isVaultLocked()).toBe(true);
    const main = walletsOf(second).find((wallet) => wallet.name === "Main")!;
    expect(await second.keySession.getSigner(main.id)).toBeNull();

    await second.lifecycle.unlockWallet({ password: PASSWORD });
    expect(await second.keySession.getSigner(main.id)).not.toBeNull();
  });

  it("stays unlocked when a pull adds only a watch wallet", async () => {
    const { first, second } = await pair();
    await first.backup.sync({ pull: true });
    await first.lifecycle.unlockWallet({ password: PASSWORD });
    await second.lifecycle.addWatchWallet({ address: "d".repeat(43), name: "Spy" });
    await second.backup.markChanged();
    await second.backup.sync();

    await first.backup.sync({ pull: true });
    expect(names(first)).toContain("Spy");
    expect(await first.keySession.isVaultLocked()).toBe(false);
  });

  it("adds nothing to a vault reset while a pull was under way", async () => {
    const { first } = await pair();
    let reset: Promise<void> | undefined;
    first.cloud.account.beforeRead = async () => {
      // Hold the session lock so the reset is queued ahead of the pull's merge.
      const gate = new Promise<void>((resolve) => setTimeout(resolve, 50));
      void first.keySession.withSessionLock(() => gate);
      reset = first.lifecycle.resetAllWallets();
    };
    const writes = first.cloud.account.writes;
    await first.backup.sync({ pull: true });
    await reset;
    expect(names(first)).toEqual([]);
    expect(first.cloud.account.writes).toBe(writes);
    expect(first.storage.entries.get(BACKUP_KEY)).toBeUndefined();
    expect(first.storage.entries.get(BACKUP_STATE_KEY)).toBeUndefined();
  });

  it("doesn't pull back a wallet deleted here while another device still has it", async () => {
    const { first, second } = await pair();
    await first.backup.sync({ pull: true });
    const travel = walletsOf(first).find((wallet) => wallet.name === "Travel")!;
    await first.lifecycle.deleteWallet({ walletId: travel.id });
    await first.backup.markChanged();
    await first.backup.sync();

    await second.backup.markChanged();
    await second.backup.sync();
    for (let round = 0; round < 2; round += 1) {
      await first.backup.sync({ pull: true });
      expect(names(first)).toEqual(["Main", "Savings", "Watched"]);
    }
    expect(names(second)).toContain("Travel");
  });

  it("pulls again on its own every few minutes, and not between", async () => {
    const { first, second } = await pair();
    await first.backup.sync({ pull: true });
    await first.lifecycle.unlockWallet({ password: PASSWORD });
    await new ContactsHandler(second.storage).saveContact({ address: "e".repeat(43), name: "Lin" });
    await second.backup.markChanged();
    await second.backup.sync();

    await first.backup.sync();
    expect((first.storage.entries.get(CONTACTS_KEY) as unknown[]).length).toBe(1);
    first.clock.now += PULL_EVERY_MS;
    await first.backup.sync();
    expect((first.storage.entries.get(CONTACTS_KEY) as unknown[]).length).toBe(2);
  });

  it("writes nothing when a pull finds nothing new", async () => {
    const { first } = await pair();
    await first.backup.sync({ pull: true });
    const writes = first.cloud.account.writes;
    await first.backup.sync({ pull: true });
    expect(first.cloud.account.writes).toBe(writes);
  });

  it("reads nothing from the account while locked", async () => {
    const { first } = await pair();
    await first.lifecycle.lockWallet();
    let reads = 0;
    const read = first.cloud.read.bind(first.cloud);
    first.cloud.read = async () => {
      reads += 1;
      return read();
    };
    await first.backup.sync({ pull: true });
    expect(reads).toBe(0);
  });

  it("pulls on the Sync button", async () => {
    const { first } = await pair();
    expect((await first.backup.syncNow()).problem).toBeNull();
    expect(names(first)).toEqual(["Main", "Savings", "Travel", "Watched"]);
  });
});
