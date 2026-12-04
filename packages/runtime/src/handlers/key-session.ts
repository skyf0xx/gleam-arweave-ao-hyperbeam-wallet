import {
  createSerializer,
  isHardwareWalletMethod,
  isRecord,
  isWatchWalletMethod,
  vaultHasPassword,
  type AutoLockTimeout,
  type HardwareDevice,
  type JWKInterface,
  type Session,
  type SessionKeyStorePort,
  type Signer,
  type StoragePort,
  type WalletMethod,
} from "@gleam/core";
import { z } from "zod";
import { signerFromKeyStore, unwrapBackupKey, zeroize, type VaultKeys } from "@gleam/core/signer";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { dappError } from "../dapp-error";
import { updateStored } from "../storage-update";
import { loadWallets } from "../stored-data";
import { WALLETS_KEY } from "../storage-keys";
import { loadBackupKey } from "./backup-state";
import { stringList } from "../guards";
import { schemaGuard } from "../schema-guard";

/**
 * The signing keys of currently-unlocked wallets, held in two places:
 *
 * - Non-extractable `CryptoKey`s (one RSA-PSS key per hash, one RSA-OAEP
 *   key) in the session key store. In the extension that is the keyring
 *   offscreen document: the keys exist only in that document's memory,
 *   and nothing key-related is written to disk. Extension code can ask
 *   the keyring to sign or decrypt but can't read the key.
 * - A `session:key:<walletId>` entry in `chrome.storage.session` with only
 *   the address and the public modulus.
 *
 * A wallet counts as unlocked only when the session lists it, its entry
 * exists and the keyring holds its key. Both stores outlive the MV3
 * service worker's idle shutdown, so a worker restart never locks a
 * wallet behind the user's back. If the keyring document is gone (Chrome
 * closed it, or it crashed), its wallets read as locked and the user
 * unlocks again.
 *
 * Unlock, lock and auto-lock each read and write both stores in several
 * steps, so they run one at a time through `withSessionLock`. Otherwise a
 * lock landing mid-unlock could leave keys behind or an unlock could
 * revive a session that was just locked. The lock belongs to one
 * `KeySession`, so the background builds exactly one and hands it to
 * every handler.
 */
const KEY_PREFIX = "session:key:";
const CACHED_WALLET_IDS_KEY = "session:cachedWalletIds";

/** Written by `wallet-lifecycle.ts`; read here so every key read can enforce auto-lock. */
export const SESSION_KEY = "session:unlockedSession";

/** A device wallet signs in the approval window; no person sees this. */
export const HARDWARE_KEY_LOOKUP = "A device wallet has no key here. It signs in the approval window.";

/** Thrown for a watch wallet, which has no key anywhere, so nothing can sign for it. */
export class WatchWalletSigningError extends Error {
  constructor() {
    super(userErrorMessage("watchOnlySign"));
    this.name = "WatchWalletSigningError";
  }
}

/**
 * The keyring refused an unlocked key. Distinct from a wrong password, so
 * the user isn't told to retype a password that was right.
 */
export class SessionKeyStorageError extends Error {
  constructor(cause: unknown) {
    super(userErrorMessage("sessionKeyStorageFailed"), { cause });
    this.name = "SessionKeyStorageError";
  }
}

export interface StoredWalletInfo {
  id: string;
  address: string;
  method: WalletMethod;
  publicKey: string;
  /** Present on hardware wallets. */
  device?: HardwareDevice;
}

const AUTO_LOCK_TIMEOUT_MS: Record<AutoLockTimeout, number | null> = {
  never: null,
  immediate: 60 * 1000,
  "5min": 5 * 60 * 1000,
  "1hr": 60 * 60 * 1000,
  "4hr": 4 * 60 * 60 * 1000,
};

/** What `chrome.storage.session` holds per unlocked wallet; the private key itself is in the session key store. */
interface SessionKeyEntry {
  address: string;
  owner: string;
}

function entryKey(walletId: string): string {
  return `${KEY_PREFIX}${walletId}`;
}

/**
 * Exactly `{ address, owner }`. Any extra field, such as the `d` or whole
 * JWK older releases stored here, marks an old entry that may hold
 * private key material.
 */
const isSessionKeyEntry = schemaGuard<SessionKeyEntry>(z.strictObject({ address: z.string(), owner: z.string() }));

/**
 * `zeroize()` (core/signer/zeroize.ts) operates on byte buffers, but these
 * entries hold base64url strings and `StoragePort` has no in-place
 * overwrite. So "zeroize before removal" means: overwrite the record with
 * a same-shape all-zero copy via `set`, then `remove` it, rather than
 * leaving plaintext the storage backend hasn't yet reclaimed. Recursive so
 * it also scrubs entries written in an older shape.
 */
function zeroStrings(value: unknown): unknown {
  if (typeof value === "string") return "0".repeat(value.length);
  if (Array.isArray(value)) return value.map(zeroStrings);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([field, inner]) => [field, zeroStrings(inner)]));
  }
  return value;
}

export const isValidSession = schemaGuard<Session>(
  z.object({
    unlockedAt: z.number(),
    lastActivityAt: z.number(),
    autoLockTimeout: z.string().refine((timeout) => Object.hasOwn(AUTO_LOCK_TIMEOUT_MS, timeout)),
    unlockedWalletIds: z.array(z.string()),
  }),
);

const CLOCK_SLACK_MS = 5 * 60_000;

/**
 * Auto-lock is judged against the persisted `Session.lastActivityAt`
 * rather than an in-memory timer, which an MV3 service worker restart
 * would drop. It is checked on every access and by a one-minute
 * `chrome.alarms` tick (`enforceAutoLock`), so it holds to within about a
 * minute. `"immediate"` locks one minute after the last activity rather
 * than at 0ms — a literal 0ms timeout would lock the wallet the moment
 * it's unlocked, before anything can ever sign with it.
 *
 * A clock set back past the last activity would otherwise read as no time
 * passing, so it locks too; the slack absorbs a network time correction.
 */
export function isSessionExpired(lastActivityAt: number, autoLockTimeout: AutoLockTimeout): boolean {
  const timeoutMs = AUTO_LOCK_TIMEOUT_MS[autoLockTimeout];
  if (timeoutMs === null) return false;
  const elapsed = Date.now() - lastActivityAt;
  return elapsed > timeoutMs || elapsed < -CLOCK_SLACK_MS;
}

/** When the open, unexpired session began, or null when the vault is locked. */
export async function openSessionUnlockedAt(storage: StoragePort): Promise<number | null> {
  const session = await storage.get<unknown>(SESSION_KEY);
  if (!isValidSession(session) || isSessionExpired(session.lastActivityAt, session.autoLockTimeout)) return null;
  return session.unlockedAt;
}

export interface KeySessionDeps {
  /** Holds the private keys; never hands one back. */
  sessionKeys: SessionKeyStorePort;
  /** Holds the session record, the per-wallet entries and the stored wallets. */
  storage: StoragePort;
}

export interface KeySession {
  /**
   * Runs `task` after every earlier one has settled. Not re-entrant: a task
   * must not call anything that takes this lock itself.
   */
  withSessionLock<T>(task: () => Promise<T>): Promise<T>;
  /**
   * Hands a wallet's decrypted keyfile to the keyring for the duration of
   * the unlocked session. Nothing here keeps a reference to `jwk`; the
   * caller's parsed copy stays in this worker's memory until garbage
   * collection. Callers hold `withSessionLock`.
   */
  cacheKey(walletId: string, jwk: JWKInterface, address: string): Promise<void>;
  /**
   * Hands the vault backup's key to the keyring for the unlocked session,
   * when backup is set up. It goes with the wallets' keys at lock. Never
   * throws: a backup that can't be unlocked must not keep the vault shut,
   * and writes then wait for an unlock that does open it. Callers hold
   * `withSessionLock`.
   */
  cacheBackupKey(keys: VaultKeys): Promise<void>;
  /** The public fields of a stored wallet, or null when no wallet has this id. */
  getStoredWallet(walletId: string): Promise<StoredWalletInfo | null>;
  /** The stored wallet's method, or null when no wallet has this id. */
  getWalletMethod(walletId: string): Promise<WalletMethod | null>;
  /**
   * Ends the session and drops every key when the auto-lock timeout has
   * passed. Called on every key read and by the background's auto-lock
   * alarm, so keys go when the timeout passes even if nothing reads them.
   * Returns whether it locked.
   */
  enforceAutoLock(): Promise<boolean>;
  /**
   * Whether the vault is locked: it holds a password-protected key and
   * there is no unexpired session. An empty vault, or one of only
   * hardware and watch wallets, has no password, so it never reads as
   * locked.
   */
  isVaultLocked(): Promise<boolean>;
  /**
   * Drops keys the keyring holds with no session to use them, such as after
   * the worker stopped between importing keys and writing the session.
   * Called once per worker start, ahead of any queued unlock.
   */
  reconcileKeyring(): Promise<void>;
  /**
   * A signer for an unlocked wallet, or `null` if it is locked. Same
   * auto-lock and hardware-wallet rules as every key read here.
   *
   * Each signature is a request to the keyring, so once the wallet locks,
   * a signer obtained earlier fails with `KeyringLockedError`.
   */
  getSigner(walletId: string): Promise<Signer | null>;
  /**
   * Drops one wallet's key, e.g. `deleteWallet` removing a wallet that was
   * unlocked. Zeroizes the session entry's strings before removing it
   * (SIGNING-KEY-ZEROIZATION-RULE-1) and removes it from the keyring.
   */
  removeCachedKey(walletId: string): Promise<void>;
  /**
   * Wipes every key: each tracked wallet's session entry, zeroized first as
   * in `removeCachedKey`, and the whole keyring, which closes its document.
   * The keyring is cleared even when an entry can't be removed; the first
   * such error is rethrown afterwards. Leaves the rest of session storage.
   */
  clearKeyCache(): Promise<void>;
  /**
   * Whether a usable key exists for this wallet, regardless of session state.
   * `wallet-lifecycle.ts` uses it to report a wallet as locked when its key
   * is missing, so the UI never shows "unlocked" for a wallet that can't sign.
   */
  isKeyStored(walletId: string): Promise<boolean>;
}

/**
 * Every member is a closure over `deps`, so callers can pass one on its
 * own (`signer: keySession.getSigner`) without binding it.
 */
export function createKeySession({ sessionKeys, storage }: KeySessionDeps): KeySession {
  async function getStoredWallet(walletId: string): Promise<StoredWalletInfo | null> {
    const wallet = (await loadWallets(storage)).find((candidate) => candidate.id === walletId);
    if (!wallet) return null;
    const { address, method, publicKey, device } = wallet;
    const info: StoredWalletInfo = { id: walletId, address, method, publicKey };
    if (device) info.device = device;
    return info;
  }

  async function getWalletMethod(walletId: string): Promise<WalletMethod | null> {
    return (await getStoredWallet(walletId))?.method ?? null;
  }

  async function zeroizeAndRemoveEntry(walletId: string): Promise<void> {
    const key = entryKey(walletId);
    const entry = await storage.get<unknown>(key);
    if (entry !== null) {
      // Overwritten only to wipe it before the remove below.
      await storage.set(key, zeroStrings(entry));
    }
    await storage.remove(key);
  }

  async function trackWalletId(walletId: string): Promise<void> {
    await updateStored<string[]>(storage, CACHED_WALLET_IDS_KEY, (current) => {
      const ids = stringList(current);
      return ids.includes(walletId) ? undefined : [...ids, walletId];
    });
  }

  async function untrackWalletId(walletId: string): Promise<void> {
    await updateStored<string[]>(storage, CACHED_WALLET_IDS_KEY, (current) =>
      stringList(current).filter((id) => id !== walletId),
    );
  }

  const withSessionLock = createSerializer();

  async function cacheKey(walletId: string, jwk: JWKInterface, address: string): Promise<void> {
    if (!jwk.d) throw new Error(userErrorMessage("keyfileNoPrivateKey"));
    try {
      await sessionKeys.importKey(walletId, jwk);
      await storage.set(entryKey(walletId), { address, owner: jwk.n } satisfies SessionKeyEntry);
      await trackWalletId(walletId);
    } catch (error) {
      // A wallet with no session entry reads as locked, so its key must not
      // stay in the keyring, where it would still sign.
      await sessionKeys.remove(walletId).catch((cleanupError: unknown) => console.error("Couldn't drop a key after a failed cache.", cleanupError));
      throw new SessionKeyStorageError(error);
    }
  }

  async function cacheBackupKey(keys: VaultKeys): Promise<void> {
    try {
      const stored = await loadBackupKey(storage);
      if (!stored) return;
      const raw = await unwrapBackupKey(stored.wrapped, keys, stored.backupId);
      try {
        await sessionKeys.importBackupKey(raw);
      } finally {
        zeroize(raw);
      }
    } catch (error) {
      console.error("Couldn't unlock the backup key; the backup waits for the next unlock.", error);
    }
  }

  /**
   * A wallet's session entry when the keyring also holds its key,
   * regardless of session state; null when either half is missing. An
   * entry in any other shape (such as the JWK or `d` older releases stored
   * here) is scrubbed and reported as locked.
   */
  async function readStoredKey(walletId: string): Promise<SessionKeyEntry | null> {
    const entry = await storage.get<unknown>(entryKey(walletId));
    if (entry === null) return null;
    // A failed keyring call here must not fail `getState`, or the popup
    // can't even open to show the wallet as locked.
    if (!isSessionKeyEntry(entry)) {
      await removeCachedKey(walletId).catch((error: unknown) => {
        console.error("Couldn't remove an old-format session key.", error);
      });
      return null;
    }
    try {
      return (await sessionKeys.has([walletId])).includes(walletId) ? entry : null;
    } catch (error) {
      console.error("Couldn't reach the keyring; treating the wallet as locked.", error);
      return null;
    }
  }

  /**
   * A vault of only hardware and watch wallets has no password to unlock with, so
   * `wallet-lifecycle.ts`'s `loadSession` keeps its session open and never
   * auto-locks it. Matched here so the alarm doesn't end a session that
   * `loadSession` would only start again.
   */
  // Reads raw records, not valid wallets: a record today's guard rejects
  // (damaged, or from a newer release) may still hold a key, so it must
  // keep the vault locking.
  async function storedWalletMethods(): Promise<Array<{ method: WalletMethod }>> {
    const wallets = await storage.get<unknown>(WALLETS_KEY);
    if (!Array.isArray(wallets)) return [];
    return wallets.flatMap((wallet: unknown) => {
      const method = isRecord(wallet) ? wallet.method : undefined;
      return typeof method === "string" ? [{ method: method as WalletMethod }] : [];
    });
  }

  async function isHardwareOnlyVault(): Promise<boolean> {
    const methods = await storedWalletMethods();
    return methods.length > 0 && !vaultHasPassword(methods);
  }

  function enforceAutoLock(): Promise<boolean> {
    return withSessionLock(async () => {
      const session = await storage.get<unknown>(SESSION_KEY);
      if (!isValidSession(session) || !isSessionExpired(session.lastActivityAt, session.autoLockTimeout)) return false;
      if (await isHardwareOnlyVault()) return false;
      try {
        await clearKeyCache();
      } finally {
        await storage.remove(SESSION_KEY);
      }
      return true;
    });
  }

  function reconcileKeyring(): Promise<void> {
    return withSessionLock(async () => {
      const session = await storage.get<unknown>(SESSION_KEY);
      if (!isValidSession(session)) await clearKeyCache();
    });
  }

  /**
   * An unlocked wallet's session entry, or `null` if the wallet is locked.
   * Handlers read keys without going through `getState`, so the auto-lock
   * timeout is enforced here too: an expired session wipes every key and
   * the session record before anything can sign. Throws
   * for a hardware wallet and `WatchWalletSigningError` for a watch
   * wallet, which never have a key here. Every hardware signing path goes
   * to the approval window first, so the hardware throw is an invariant:
   * a keyless wallet counts as unlocked, and without it a slipped call
   * would report the wallet locked.
   */
  async function getUnlockedKey(walletId: string): Promise<SessionKeyEntry | null> {
    const method = await getWalletMethod(walletId);
    if (method !== null && isHardwareWalletMethod(method)) throw new Error(dappError(HARDWARE_KEY_LOOKUP));
    if (method !== null && isWatchWalletMethod(method)) throw new WatchWalletSigningError();
    const session = await storage.get<unknown>(SESSION_KEY);
    if (!isValidSession(session)) return null;
    if (isSessionExpired(session.lastActivityAt, session.autoLockTimeout)) {
      await enforceAutoLock();
      return null;
    }
    if (!session.unlockedWalletIds.includes(walletId)) return null;
    return readStoredKey(walletId);
  }

  async function getSigner(walletId: string): Promise<Signer | null> {
    const entry = await getUnlockedKey(walletId);
    return entry ? signerFromKeyStore(sessionKeys, walletId, entry) : null;
  }

  async function removeCachedKey(walletId: string): Promise<void> {
    try {
      await zeroizeAndRemoveEntry(walletId);
      await untrackWalletId(walletId);
    } finally {
      await sessionKeys.remove(walletId);
    }
  }

  async function clearKeyCache(): Promise<void> {
    try {
      const ids = (await storage.get<string[]>(CACHED_WALLET_IDS_KEY)) ?? [];
      const results = await Promise.allSettled(ids.map((id) => zeroizeAndRemoveEntry(id)));
      await storage.remove(CACHED_WALLET_IDS_KEY);
      const failed = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      if (failed) throw failed.reason;
    } finally {
      await sessionKeys.clear();
    }
  }

  async function isKeyStored(walletId: string): Promise<boolean> {
    return (await readStoredKey(walletId)) !== null;
  }

  async function isVaultLocked(): Promise<boolean> {
    if (!vaultHasPassword(await storedWalletMethods())) return false;
    const session = await storage.get<unknown>(SESSION_KEY);
    if (!isValidSession(session)) return true;
    if (isSessionExpired(session.lastActivityAt, session.autoLockTimeout)) {
      await enforceAutoLock();
      return true;
    }
    return false;
  }

  return {
    withSessionLock,
    isVaultLocked,
    cacheKey,
    cacheBackupKey,
    getStoredWallet,
    getWalletMethod,
    enforceAutoLock,
    reconcileKeyring,
    getSigner,
    removeCachedKey,
    clearKeyCache,
    isKeyStored,
  };
}
