import {
  deriveAddress,
  capabilitiesFor,
  AUTO_LOCK_TIMEOUTS,
  keyfileFilename,
  validateJWKShape,
  validatePassword,
  type Argon2idParams,
  type DisplaySettings,
  type DownloadPort,
  type FileDownloadResult,
  type JWKInterface,
  type LockSettings,
  type Session,
  type StoragePort,
  type ThemeSettings,
  type VaultEnvelope,
  type Wallet,
  type WalletState,
  type WalletSummary,
} from "@gleam/core";
import { BROWSER_HISTORY_KEY, BROWSER_RECENT_SITES_KEY, BROWSER_SAVED_SITES_KEY, BROWSER_SITE_ICONS_KEY } from "./browser-sites";
import {
  decryptFromEnvelope,
  openEnvelope,
  DEFAULT_ARGON2ID_PARAMS,
  encryptToEnvelope,
  envelopeNeedsUpgrade,
  newVaultSalt,
  openBackupKey,
  VaultKdfError,
  VaultKeys,
  zeroize,
  type EncryptOptions,
  generateJWK,
  wrapBackupKey,
} from "@gleam/core/signer";
import { openSessionUnlockedAt, type KeySession } from "./key-session";
import {
  LOCK_SETTINGS_KEY,
  loadDisplaySettings,
  loadLockSettings,
  loadThemeSettings,
  saveDisplaySettings,
  saveThemeSettings,
} from "./lifecycle-settings";
import { addHardwareWallet, addWatchWallet, confirmWalletBackup, deleteWallet, keylessAddressError, renameWallet, switchWallet } from "./keyless-wallets";
import { loadActiveWalletId, saveWallets, toSummary } from "./wallet-records";
import { hasVaultPassword, keylessWalletIds, loadSession, lockSession, saveSession } from "./wallet-session";
import { POINTS_STORAGE_KEYS } from "./points";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { ACTIVE_WALLET_ID_KEY, BACKUP_KEY, BACKUP_STATE_KEY, WATCHED_PROCESS_IDS_KEY_PREFIX } from "../storage-keys";
import { activityLogKey, loadWallets } from "../stored-data";
import { dappError } from "../dapp-error";
import { updateStored } from "../storage-update";
import { isStoredBackupKey, loadBackupKey, updateBackupState, type StoredBackupKey } from "./backup-state";

/**
 * Background-side implementation of `ProtocolMap`'s wallet-lifecycle
 * methods (`packages/messaging/src/protocol.ts`) — the actual business
 * logic the messaging dispatcher routes `createWallet`/`importWallet`/
 * .../`getState` calls into. Constructed with an injected `StoragePort`
 * rather than importing the concrete adapter, per the hexagonal boundary:
 * this file is allowed to know about `StoragePort`'s shape, never about
 * `wxt/utils/storage`.
 *
 * Storage schema (all keys are this handler's own concern — `StoragePort`
 * is shape-agnostic on area per its doc comment):
 * - `local:wallets`      — `Wallet[]`, encrypted-only (never plaintext
 *   key material).
 * - `local:activeWalletId` — `string | null`.
 * - `local:lockSettings` — `LockSettings`, default `{ autoLockTimeout:
 *   "1hr" }`.
 * - `local:themeSettings` — `ThemeSettings`, default `{ theme: "light" }`
 *   (no OS-driven default, light always wins when nothing is stored).
 * - `local:displaySettings` — `DisplaySettings`; with nothing stored, the
 *   currency follows the browser locale's region.
 * - `session:unlockedSession` — `Session`, routed to `chrome.storage.session`
 *   (memory-only, cleared on browser close) by the storage adapter's own
 *   `local:`/`session:` area routing — this handler only ever reads/writes
 *   the `session:` prefix for it, never `local:`.
 *
 * `Session` itself records only bookkeeping (`unlockedAt`,
 * `lastActivityAt`, `autoLockTimeout`, `unlockedWalletIds`) — never a
 * password or key. But requiring every later signing call to carry a
 * freshly-typed password made "unlocked" a fiction (every action
 * re-prompted), which is not how a wallet extension is supposed to behave
 * once the user has entered their password — see `key-session.ts`:
 * `unlockWallet`, `createWallet`, and `importWallet` all import the
 * wallet's JWK as non-extractable session keys there (the latter two
 * already have the plaintext JWK in hand before encrypting it, so no extra
 * decrypt is needed), so `TransferHandler`/`ApprovalHandler` can sign
 * without asking for the password again. `lockWallet` and an expired
 * auto-lock timeout both clear that cache. Expiry is checked by
 * `loadSession` here, by `getSigner` on every key read, since signing
 * handlers never go through `getState`, and by the background's auto-lock
 * alarm. Every method that reads or changes the session runs under
 * `withSessionLock`, so a lock and an unlock never interleave.
 */

function sameEnvelope(a: VaultEnvelope, b: VaultEnvelope): boolean {
  return a.version === b.version && a.salt === b.salt && a.iv === b.iv && a.ciphertext === b.ciphertext;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

interface EnvelopeUpgrade {
  walletId: string;
  from: VaultEnvelope;
  to: VaultEnvelope;
}

/** A wallet an unlock opened, and whether only the password as typed (not its NFC form) opened it. */
interface OpenedWallet {
  wallet: Wallet;
  envelope: VaultEnvelope;
  sealedAsTyped: boolean;
}

function jwkToBytes(jwk: JWKInterface): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify(jwk)) as Uint8Array<ArrayBuffer>;
}

/**
 * Extends (or starts) the unlocked session to include a just-created/
 * imported wallet: the new wallet is immediately usable without a second
 * unlock prompt, since the password was just typed to set it.
 *
 * The session is loaded before the key is cached. loadSession may clear
 * the key cache (an expired session, or a session that listed only
 * hardware wallets before this keyfile gave the vault a password), and
 * that must not take the new key with it.
 *
 * `persist` writes the wallet and the active pointer. It runs only once
 * the keyring has taken the key, so a key it refuses leaves nothing stored
 * that a later unlock would trip on.
 */
async function unlockNewWallet(
  storage: StoragePort,
  keySession: KeySession,
  wallets: Wallet[],
  walletId: string,
  jwk: JWKInterface,
  address: string,
  persist: () => Promise<void>,
): Promise<void> {
  const existing = await loadSession(storage, keySession, wallets);
  await keySession.cacheKey(walletId, jwk, address);
  try {
    await persist();
  } catch (error) {
    await keySession.removeCachedKey(walletId).catch(() => {});
    throw error;
  }
  const lockSettings = await loadLockSettings(storage);
  const now = Date.now();

  if (existing === null) {
    await saveSession(storage, {
      unlockedAt: now,
      lastActivityAt: now,
      autoLockTimeout: lockSettings.autoLockTimeout,
      unlockedWalletIds: [walletId],
    });
    return;
  }

  if (!existing.unlockedWalletIds.includes(walletId)) {
    await saveSession(storage, {
      ...existing,
      lastActivityAt: now,
      unlockedWalletIds: [...existing.unlockedWalletIds, walletId],
    });
  }
}

export interface WalletLifecycleOptions {
  /** Argon2id cost for new and re-encrypted envelopes. */
  kdfParams?: Argon2idParams;
  /** Where `downloadKeyfile` saves the keyfile. */
  downloads?: DownloadPort;
}

export class WalletLifecycleHandler {
  private readonly kdfParams: Argon2idParams;
  private readonly downloads: DownloadPort | undefined;
  private pendingUpgrade: Promise<void> = Promise.resolve();

  constructor(
    private readonly storage: StoragePort,
    private readonly keySession: KeySession,
    options: WalletLifecycleOptions = {},
  ) {
    this.kdfParams = options.kdfParams ?? DEFAULT_ARGON2ID_PARAMS;
    this.downloads = options.downloads;
  }

  /**
   * Encryption settings for a new envelope in a vault where `opened` is an
   * envelope the password already decrypted. Reusing a current envelope's
   * salt and params lets `keys` serve the new envelope without a second
   * Argon2id run, and keeps unlock at one derivation for the whole vault.
   */
  private encryptOptionsFor(opened: VaultEnvelope | null): EncryptOptions {
    if (opened?.version === 2 && !envelopeNeedsUpgrade(opened, this.kdfParams)) {
      const { memoryKiB, iterations, parallelism, salt } = opened;
      return { params: { memoryKiB, iterations, parallelism }, salt };
    }
    return { params: this.kdfParams };
  }

  /**
   * Every wallet shares the one vault password. The first wallet sets it,
   * so it must pass the password policy. Later wallets must reuse it: the
   * password has to open an existing envelope, or the vault would end up
   * with wallets that unlock under different passwords. The policy check
   * is skipped then, because a password that opens the vault is the vault
   * password even if it predates the current policy.
   */
  private async checkNewWalletPassword(keys: VaultKeys, password: string): Promise<EncryptOptions> {
    const wallets = await loadWallets(this.storage);
    if (!hasVaultPassword(wallets)) {
      const passwordCheck = validatePassword(password);
      if (!passwordCheck.valid) {
        throw new Error(passwordCheck.reason);
      }
      return this.encryptOptionsFor(null);
    }
    const opened = await this.opensVault(wallets, keys);
    if (!opened) {
      throw new Error(userErrorMessage("vaultPasswordFailed"));
    }
    return this.encryptOptionsFor(opened);
  }

  /**
   * The first stored envelope `keys` decrypts, or null if the password
   * opens none. Throws `VaultKdfError` instead of returning null when an
   * envelope couldn't be checked at all, so that never reads as a wrong
   * password.
   */
  private async opensVault(wallets: Wallet[], keys: VaultKeys): Promise<VaultEnvelope | null> {
    const activeWalletId = await loadActiveWalletId(this.storage, wallets);
    const encrypted = [
      ...wallets.filter((wallet) => wallet.id === activeWalletId),
      ...wallets.filter((wallet) => wallet.id !== activeWalletId),
    ].flatMap((wallet) => (wallet.encryptedKeyfile ? [{ wallet, envelope: wallet.encryptedKeyfile }] : []));

    let kdfError: VaultKdfError | null = null;
    for (const { wallet, envelope } of encrypted) {
      try {
        const plaintext = await decryptFromEnvelope(envelope, keys, wallet.id, wallet.address);
        zeroize(plaintext);
        return envelope;
      } catch (error) {
        if (!(error instanceof VaultKdfError)) continue;
        // Wrong password or unreadable for this wallet; a vault from before
        // the shared password may have others that it opens.
        kdfError ??= error;
      }
    }
    if (kdfError) throw kdfError;
    return null;
  }

  /** Throws unless the vault has a password and `password` is it. */
  async checkVaultPassword(req: { password: string }): Promise<void> {
    const wallets = await loadWallets(this.storage);
    if (!hasVaultPassword(wallets)) {
      throw new Error(userErrorMessage("noVaultPassword"));
    }
    if (!(await this.opensVault(wallets, new VaultKeys(req.password)))) {
      throw new Error(userErrorMessage("vaultPasswordFailed"));
    }
  }

  /**
   * `opens: false` only when the password definitely opens nothing,
   * including a vault with no password. A check that couldn't run
   * rejects instead, so a caller never mistakes it for a wrong password.
   */
  async probeVaultPassword(req: { password: string }): Promise<{ opens: boolean }> {
    const wallets = await loadWallets(this.storage);
    if (!hasVaultPassword(wallets)) return { opens: false };
    return { opens: (await this.opensVault(wallets, new VaultKeys(req.password))) !== null };
  }

  async hasVaultPassword(): Promise<boolean> {
    return hasVaultPassword(await loadWallets(this.storage));
  }

  async createWallet(req: { name: string; password: string }): Promise<WalletSummary> {
    return this.keySession.withSessionLock(async () => {
      const keys = new VaultKeys(req.password);
      const encryptOptions = await this.checkNewWalletPassword(keys, req.password);

      const jwk = await generateJWK();
      const address = await deriveAddress(jwk);
      const now = Date.now();
      const id = crypto.randomUUID();

      // Encrypt before this key material ever reaches storage — the
      // plaintext JWK bytes are zeroized inside encryptToEnvelope's own
      // finally block, never persisted anywhere themselves.
      const encryptedKeyfile = await encryptToEnvelope(jwkToBytes(jwk), keys, id, address, encryptOptions);

      const wallet: Wallet = {
        id,
        address,
        name: req.name,
        method: "jwk",
        publicKey: jwk.n,
        createdAt: now,
        updatedAt: now,
        encryptedKeyfile,
        backupConfirmedAt: null,
      };

      const wallets = await loadWallets(this.storage);
      wallets.push(wallet);
      await unlockNewWallet(this.storage, this.keySession, wallets, wallet.id, jwk, address, async () => {
        await saveWallets(this.storage, wallets);
        await this.storage.set(ACTIVE_WALLET_ID_KEY, wallet.id);
      });

      return toSummary(wallet);
    });
  }

  async importWallet(req: {
    jwk: unknown;
    name: string;
    password: string;
  }): Promise<WalletSummary> {
    return this.keySession.withSessionLock(async () => {
      const keys = new VaultKeys(req.password);
      const encryptOptions = await this.checkNewWalletPassword(keys, req.password);

      const shapeCheck = validateJWKShape(req.jwk);
      if (!shapeCheck.valid) {
        throw new Error(shapeCheck.reason);
      }

      const address = await deriveAddress(shapeCheck.jwk);
      const wallets = await loadWallets(this.storage);

      // Same key, already in the vault: switch to it instead of adding a
      // second row that would share one address across two wallet ids, which
      // would fork the activity log and token list the address is keyed by.
      const existing = wallets.find((wallet) => wallet.address === address);
      const keyless = existing ? await keylessAddressError(existing) : null;
      if (keyless) throw keyless;
      if (existing) {
        await unlockNewWallet(this.storage, this.keySession, wallets, existing.id, shapeCheck.jwk, address, () =>
          this.storage.set(ACTIVE_WALLET_ID_KEY, existing.id),
        );
        return toSummary(existing);
      }

      const now = Date.now();
      const id = crypto.randomUUID();

      const encryptedKeyfile = await encryptToEnvelope(
        jwkToBytes(shapeCheck.jwk),
        keys,
        id,
        address,
        encryptOptions,
      );

      const wallet: Wallet = {
        id,
        address,
        name: req.name,
        method: "jwk",
        publicKey: shapeCheck.jwk.n,
        createdAt: now,
        updatedAt: now,
        encryptedKeyfile,
        backupConfirmedAt: null,
      };

      // Re-read: an envelope upgrade may have written while Argon2id ran.
      const current = await loadWallets(this.storage);
      current.push(wallet);
      await unlockNewWallet(this.storage, this.keySession, current, wallet.id, shapeCheck.jwk, address, async () => {
        await saveWallets(this.storage, current);
        await this.storage.set(ACTIVE_WALLET_ID_KEY, wallet.id);
      });

      return toSummary(wallet);
    });
  }

  addHardwareWallet(req: Parameters<typeof addHardwareWallet>[2]): Promise<WalletSummary> {
    return addHardwareWallet(this.storage, this.keySession, req);
  }

  addWatchWallet(req: { address: string; name?: string }): Promise<WalletSummary> {
    return addWatchWallet(this.storage, this.keySession, req);
  }

  deleteWallet(req: { walletId: string }): Promise<void> {
    return deleteWallet(this.storage, this.keySession, req);
  }

  renameWallet(req: { walletId: string; name: string }): Promise<void> {
    return renameWallet(this.storage, this.keySession, req);
  }

  confirmWalletBackup(req: { walletId: string }): Promise<void> {
    return confirmWalletBackup(this.storage, this.keySession, req);
  }

  switchWallet(req: { walletId: string }): Promise<void> {
    return switchWallet(this.storage, req);
  }

  /**
   * At most one `downloadKeyfile` per wallet: a newer call, or
   * `cancelKeyfileDownload`, ends an older one still waiting for the
   * `downloads` grant, so one grant can't release two saves.
   */
  private readonly keyfileDownloads = new Map<string, AbortController>();

  async downloadKeyfile(req: { walletId: string; password: string }): Promise<FileDownloadResult> {
    const downloads = this.downloads;
    if (!downloads) {
      throw new Error(userErrorMessage("keyfileDownloadsUnavailable"));
    }
    const wallets = await loadWallets(this.storage);
    const wallet = wallets.find((w) => w.id === req.walletId);
    if (wallet?.method === "watch") {
      throw new Error(userErrorMessage("keyfileNoneWatch"));
    }
    if (wallet && !capabilitiesFor(wallet.method).exportKey) {
      throw new Error(userErrorMessage("keyfileNoneHardware"));
    }
    if (!wallet || !wallet.encryptedKeyfile) {
      throw new Error(userErrorMessage("keyfileNoKeyMaterial", { wallet: req.walletId }));
    }
    const envelope = wallet.encryptedKeyfile;
    // One VaultKeys so the decrypt after a permission grant reuses the
    // derived key instead of running Argon2id again.
    const keys = new VaultKeys(req.password);
    const decrypt = () => decryptFromEnvelope(envelope, keys, wallet.id, wallet.address);

    this.keyfileDownloads.get(wallet.id)?.abort();
    const current = new AbortController();
    this.keyfileDownloads.set(wallet.id, current);
    let plaintext: Uint8Array;
    try {
      // Decrypting first means a wrong password fails at once, while the
      // popup may still be open, rather than after the permission prompt.
      plaintext = await decrypt();
      if (!(await downloads.isAllowed())) {
        // Nothing decrypted is held while waiting for the grant.
        zeroize(plaintext);
        if (!(await downloads.ensureAllowed(current.signal))) {
          return { ok: false, reason: "permission" };
        }
        plaintext = await decrypt();
      }
    } finally {
      if (this.keyfileDownloads.get(wallet.id) === current) this.keyfileDownloads.delete(wallet.id);
    }

    // The envelope holds the keyfile's JSON bytes as created or imported,
    // so they are saved as-is: a standard keyfile any Arweave wallet reads.
    let result: FileDownloadResult;
    try {
      result = await downloads.saveFile({
        filename: keyfileFilename(wallet.name),
        mimeType: "application/json",
        bytes: plaintext,
      });
    } finally {
      zeroize(plaintext);
    }
    // Recorded here, not by the UI: a save dialog or permission prompt can
    // close the popup before it hears back.
    if (result.ok) await this.confirmWalletBackup({ walletId: wallet.id });
    return result;
  }

  /** Ends a `downloadKeyfile` still waiting for the `downloads` grant, e.g. after the user denied it. */
  cancelKeyfileDownload(req: { walletId: string }): void {
    this.keyfileDownloads.get(req.walletId)?.abort();
    this.keyfileDownloads.delete(req.walletId);
  }

  /** Immediately clears unlocked-session state and every cached signing key, regardless of any auto-lock timeout. */
  async lockWallet(): Promise<void> {
    return this.keySession.withSessionLock(async () => {
      await lockSession(this.storage, this.keySession);
    });
  }

  /**
   * The "forgot password" destructive reset: wipes every stored wallet,
   * each wallet's activity log and watched tokens, the active-wallet
   * pointer, and the unlocked session. dApp grants and pending approvals
   * are `ApprovalHandler.revokeAllAccess`'s to clear; the background
   * calls both.
   */
  async resetAllWallets(): Promise<void> {
    return this.keySession.withSessionLock(async () => {
      try {
        await this.keySession.clearKeyCache();
      } finally {
        await this.wipeVault();
      }
    });
  }

  private async wipeVault(): Promise<void> {
    const wallets = await loadWallets(this.storage);
    await Promise.all(
      wallets.flatMap((wallet) => [
        this.storage.remove(activityLogKey(wallet.address)),
        this.storage.remove(`${WATCHED_PROCESS_IDS_KEY_PREFIX}${wallet.address}`),
      ]),
    );
    await saveWallets(this.storage, []);
    await this.storage.remove(ACTIVE_WALLET_ID_KEY);
    await this.storage.remove(BROWSER_SAVED_SITES_KEY);
    await this.storage.remove(BROWSER_RECENT_SITES_KEY);
    await this.storage.remove(BROWSER_SITE_ICONS_KEY);
    await this.storage.remove(BROWSER_HISTORY_KEY);
    // The file stays in the account: a reset is for a forgotten password, and it may be remembered.
    await this.storage.remove(BACKUP_KEY);
    await this.storage.remove(BACKUP_STATE_KEY);
    // Points state is keyed to the wiped wallets and to this install's device
    // registration; leaving it behind would hand the memberships, any pending
    // invite code and the heartbeat registration to the next wallet created.
    await Promise.all(POINTS_STORAGE_KEYS.map((key) => this.storage.remove(key)));
    await saveSession(this.storage, null);
  }

  /**
   * Tries the last-active wallet's password first, then opportunistically
   * the same password against every other stored wallet — each mismatch
   * fails silently (never surfaced as a per-wallet prompt). Every wallet that unlocks
   * successfully has its key imported as non-extractable session keys
   * (`key-session.ts`) so later signing calls (transfer/approval)
   * don't need the password again for the rest of this unlocked session.
   *
   * Envelopes below the current KDF cost (every PBKDF2 one), and those
   * only the password as typed opens (sealed before passwords were
   * NFC-normalized), are then re-encrypted under Argon2id from the NFC
   * form, since this is the only time the password is known. That runs after the session is saved and is not awaited, so
   * it never delays or fails the unlock.
   */
  async unlockWallet(req: { password: string; onlyIfSessionUnlockedAt?: number | null }): Promise<{ unlockedWalletIds: string[] }> {
    return this.keySession.withSessionLock(async () => {
      // A caller that kept the password (a backup write) unlocks only in the session it began in, so a lock since holds.
      if (req.onlyIfSessionUnlockedAt !== undefined) {
        const open = await openSessionUnlockedAt(this.storage);
        if (open === null || open !== req.onlyIfSessionUnlockedAt) return { unlockedWalletIds: [] };
      }
      const wallets = await loadWallets(this.storage);
      const activeWalletId = await loadActiveWalletId(this.storage, wallets);
      const ordered = [
        ...wallets.filter((wallet) => wallet.id === activeWalletId),
        ...wallets.filter((wallet) => wallet.id !== activeWalletId),
      ];

      const keys = new VaultKeys(req.password);
      const unlockedWalletIds: string[] = [];
      const opened: OpenedWallet[] = [];
      let kdfError: VaultKdfError | null = null;
      let keyError: unknown = null;
      const importedWalletIds: string[] = [];
      try {
        for (const wallet of ordered) {
          if (!wallet.encryptedKeyfile) continue;
          let jwk: JWKInterface;
          let sealedAsTyped: boolean;
          try {
            const result = await openEnvelope(wallet.encryptedKeyfile, keys, wallet.id, wallet.address);
            const { plaintext } = result;
            sealedAsTyped = result.sealedAsTyped;
            try {
              jwk = JSON.parse(new TextDecoder().decode(plaintext)) as JWKInterface;
            } finally {
              zeroize(plaintext);
            }
          } catch (error) {
            // Wrong password for this wallet — silent per-wallet fallback,
            // never surfaced as a separate prompt. An envelope that couldn't be
            // checked at all is reported only if nothing else unlocks.
            if (error instanceof VaultKdfError) kdfError ??= error;
            continue;
          }
          // Outside the wrong-password catch: a key the keyring refuses
          // leaves that one wallet locked, so one bad record can't keep the
          // others shut. When nothing else unlocks, the failure reaches the
          // user as itself.
          importedWalletIds.push(wallet.id);
          try {
            await this.keySession.cacheKey(wallet.id, jwk, wallet.address);
          } catch (error) {
            keyError ??= error;
            await this.keySession.removeCachedKey(wallet.id).catch(() => {});
            continue;
          }
          unlockedWalletIds.push(wallet.id);
          opened.push({ wallet, envelope: wallet.encryptedKeyfile, sealedAsTyped });
        }

        if (unlockedWalletIds.length === 0 && keyError) throw keyError;
        if (unlockedWalletIds.length === 0 && kdfError) throw kdfError;
        // A vault of only hardware and watch wallets has no password, so
        // there is nothing to check it against.
        if (unlockedWalletIds.length === 0 && hasVaultPassword(wallets)) {
          throw new Error(
            userErrorMessage("passwordFailed"),
          );
        }
        unlockedWalletIds.push(...keylessWalletIds(ordered));
        if (unlockedWalletIds.length === 0) {
          throw new Error(userErrorMessage("noWalletToUnlock"));
        }

        const now = Date.now();
        const lockSettings = await loadLockSettings(this.storage);
        const session: Session = {
          unlockedAt: now,
          lastActivityAt: now,
          autoLockTimeout: lockSettings.autoLockTimeout,
          unlockedWalletIds,
        };
        await saveSession(this.storage, session);
        await this.keySession.cacheBackupKey(keys);

        this.pendingUpgrade = Promise.all([
          this.upgradeEnvelopes(opened, keys, req.password),
          this.resealBackupKey(keys, req.password).catch((error: unknown) => {
            console.warn("Gleam kept the backup key's wrap; the reseal will retry on the next unlock.", error);
          }),
        ]).then(() => {});
        return { unlockedWalletIds };
      } catch (error) {
        // Keys this attempt imported must not outlive it: no session will list them.
        await Promise.allSettled(importedWalletIds.map((walletId) => this.keySession.removeCachedKey(walletId)));
        throw error;
      }
    });
  }

  /** Settles once the envelope upgrade started by the last unlock has finished or given up. */
  envelopeUpgradeSettled(): Promise<void> {
    return this.pendingUpgrade;
  }

  /**
   * Wraps the stored backup key again under the NFC form of the password
   * when only the password as typed opens it, as `upgradeEnvelopes` does
   * for the wallets, so the backup keeps working once the NFC form is
   * typed. Keeps the wrap's salt and cost, reads the new wrap back with a
   * key derived afresh, and replaces only the wrap it opened. The backup
   * is then marked changed, so the account's file gets the new wrap too.
   */
  private async resealBackupKey(keys: VaultKeys, password: string): Promise<void> {
    const stored = await loadBackupKey(this.storage);
    if (stored?.wrapped.version !== 2) return;
    const { backupId, wrapped } = stored;
    const opened = await openBackupKey(wrapped, keys, backupId);
    try {
      if (!opened.sealedAsTyped) return;
      const { memoryKiB, iterations, parallelism, salt } = wrapped;
      const params = { memoryKiB, iterations, parallelism };
      const resealed = await wrapBackupKey(opened.raw.slice(), keys, backupId, { params, salt });
      const check = await openBackupKey(resealed, new VaultKeys(password), backupId);
      const matches = !check.sealedAsTyped && sameBytes(check.raw, opened.raw);
      zeroize(check.raw);
      if (!matches) throw new Error(dappError("The rewrapped backup key didn't read back."));
      const written = await updateStored<StoredBackupKey>(this.storage, BACKUP_KEY, (current) =>
        isStoredBackupKey(current) && sameEnvelope(current.wrapped, wrapped) ? { backupId, wrapped: resealed } : undefined,
      );
      if (written) await updateBackupState(this.storage, (state) => ({ ...state, dirtyAt: Date.now() }));
    } finally {
      zeroize(opened.raw);
    }
  }

  /**
   * Re-encrypts each outdated envelope in `opened` and writes them all in
   * one `local:wallets` set, which chrome.storage applies atomically: a
   * failure anywhere leaves every old envelope in place. Each new envelope
   * is decrypted and compared before the write, with a key derived afresh
   * from the password: `keys` already holds the derived key in memory, so
   * reading back through it would not catch a derivation that comes out
   * differently next time and locks the wallet for good. It replaces the stored
   * one only if that is still the envelope that was opened, so a wallet
   * deleted or re-keyed meanwhile is left alone.
   */
  private async upgradeEnvelopes(
    opened: OpenedWallet[],
    keys: VaultKeys,
    password: string,
  ): Promise<void> {
    try {
      const isOutdated = ({ envelope, sealedAsTyped }: OpenedWallet) =>
        sealedAsTyped || envelopeNeedsUpgrade(envelope, this.kdfParams);
      const outdated = opened.filter(isOutdated);
      if (outdated.length === 0) return;
      const current = opened.find((entry) => !isOutdated(entry));
      const encryptOptions = this.encryptOptionsFor(current?.envelope ?? null);
      // Without a current envelope to share, every upgrade still shares one
      // fresh salt, so the next unlock derives a single key.
      const salt = encryptOptions.salt ?? newVaultSalt();

      const verifyKeys = new VaultKeys(password);
      const upgrades: EnvelopeUpgrade[] = [];
      for (const { wallet, envelope } of outdated) {
        const plaintext = await decryptFromEnvelope(envelope, keys, wallet.id, wallet.address);
        try {
          const upgraded = await encryptToEnvelope(
            plaintext.slice(),
            keys,
            wallet.id,
            wallet.address,
            { ...encryptOptions, salt },
          );
          const check = await openEnvelope(upgraded, verifyKeys, wallet.id, wallet.address);
          // The rewrite must open under the NFC form, or the fallback would hide a failed reseal.
          const matches = !check.sealedAsTyped && sameBytes(check.plaintext, plaintext);
          zeroize(check.plaintext);
          if (!matches) throw new Error(userErrorMessage("keyfileReadBackFailed"));
          upgrades.push({ walletId: wallet.id, from: envelope, to: upgraded });
        } finally {
          zeroize(plaintext);
        }
      }

      // The unlock starts this inside its own lock without awaiting it, so
      // this queues behind that unlock rather than waiting on itself.
      await this.keySession.withSessionLock(async () => {
        const stored = await loadWallets(this.storage);
        let changed = false;
        const next = stored.map((wallet) => {
          const upgrade = upgrades.find((candidate) => candidate.walletId === wallet.id);
          if (!upgrade || !wallet.encryptedKeyfile || !sameEnvelope(wallet.encryptedKeyfile, upgrade.from)) {
            return wallet;
          }
          changed = true;
          return { ...wallet, encryptedKeyfile: upgrade.to };
        });
        if (changed) await saveWallets(this.storage, next);
      });
    } catch (error) {
      console.warn("Gleam kept the existing keyfile encryption; the upgrade will retry on the next unlock.", error);
    }
  }

  /**
   * Reads the wallets and session. Only `recordActivity` refreshes
   * `lastActivityAt`, and only the extension pages' own messages pass it
   * (popup and side panel mounts, and the user's answer in an approval
   * window, which a site opens and so doesn't count by loading): a connected
   * site's reads and background housekeeping also call this, and counting
   * those would let a polling page keep the vault unlocked past auto-lock.
   * Refreshed only for a session `loadSession` didn't just expire.
   */
  async getState({ recordActivity = false }: { recordActivity?: boolean } = {}): Promise<WalletState> {
    return this.keySession.withSessionLock(async () => {
      const wallets = await loadWallets(this.storage);
      const activeWalletId = await loadActiveWalletId(this.storage, wallets);
      let session = await loadSession(this.storage, this.keySession, wallets);

      if (session !== null && recordActivity) {
        session = { ...session, lastActivityAt: Date.now() };
        await saveSession(this.storage, session);
      }

      return {
        wallets: wallets.map(toSummary),
        activeWalletId,
        session,
      };
    });
  }

  /**
   * `ProtocolMap.getLockSettings`'s backing read — the same
   * `loadLockSettings` module function `setLockSettings`/`unlockWallet`
   * already use internally, exposed as a public method so the dispatcher
   * (`create-runtime.ts`) has something to wire
   * `getLockSettings` to.
   */
  async getLockSettings(): Promise<LockSettings> {
    return loadLockSettings(this.storage);
  }

  /**
   * Not part of this layer's named scope (`ProtocolMap`'s "settings"
   * group, not "wallet lifecycle") — included here only because
   * `lockWallet`'s "Lock now" screen sits directly beside the auto-lock
   * timeout picker and both write the same `Session` record.
   */
  async setLockSettings(req: LockSettings): Promise<void> {
    return this.keySession.withSessionLock(async () => {
      if (!AUTO_LOCK_TIMEOUTS.includes(req.autoLockTimeout)) {
        throw new Error(dappError(`Invalid auto-lock timeout "${req.autoLockTimeout}".`));
      }
      await this.storage.set(LOCK_SETTINGS_KEY, req);

      const wallets = await loadWallets(this.storage);
      const session = await loadSession(this.storage, this.keySession, wallets);
      if (session !== null) {
        await saveSession(this.storage, { ...session, autoLockTimeout: req.autoLockTimeout });
      }
    });
  }

  /**
   * `ProtocolMap.getThemePreference`'s backing read — mirrors
   * `getLockSettings`, exposed as a public method so the dispatcher
   * (`create-runtime.ts`) has something to wire
   * `getThemePreference` to.
   */
  async getThemePreference(): Promise<ThemeSettings> {
    return loadThemeSettings(this.storage);
  }

  /**
   * `ProtocolMap.setThemePreference`'s backing write. Wallet-owner-only
   * local UI setting (see `protocol.ts`'s doc comment on
   * `getThemePreference`) — no session or other stored record depends on
   * the theme value, unlike `setLockSettings`'s session-timeout sync.
   */
  async setThemePreference(req: ThemeSettings): Promise<void> {
    await saveThemeSettings(this.storage, req);
  }

  async getDisplaySettings(): Promise<DisplaySettings> {
    return loadDisplaySettings(this.storage);
  }

  async setDisplaySettings(req: DisplaySettings): Promise<void> {
    await saveDisplaySettings(this.storage, req);
  }
}
