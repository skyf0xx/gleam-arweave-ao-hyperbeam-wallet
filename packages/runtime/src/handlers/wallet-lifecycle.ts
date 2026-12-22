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
import { checkedWalletSource, loadActiveWalletId, saveWallets, toSummary } from "./wallet-records";
import { hasVaultPassword, keylessWalletIds, loadSession, lockSession, saveSession } from "./wallet-session";
import { POINTS_STORAGE_KEYS } from "./points";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { ACTIVE_WALLET_ID_KEY, BACKUP_KEY, BACKUP_STATE_KEY, WATCHED_PROCESS_IDS_KEY_PREFIX } from "../storage-keys";
import { activityLogKey, loadWallets } from "../stored-data";
import { dappError } from "../dapp-error";
import { updateStored } from "../storage-update";
import { isStoredBackupKey, loadBackupKey, updateBackupState, type StoredBackupKey } from "./backup-state";

/**
 * `Session` records only bookkeeping (`unlockedAt`, `lastActivityAt`,
 * `autoLockTimeout`, `unlockedWalletIds`), never a password or key.
 * `unlockWallet`, `createWallet` and `importWallet` import each wallet's
 * JWK as non-extractable session keys (`key-session.ts`) so
 * `TransferHandler`/`ApprovalHandler` can sign without the password again.
 * `lockWallet` and an expired auto-lock timeout both clear that cache.
 * Every method that reads or changes the session runs under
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
 * The session is loaded before the key is cached: `loadSession` can clear
 * an expired or hardware-only key cache, and that must not take the new
 * key with it. `persist` runs only once the keyring has accepted the key,
 * so a refused key leaves nothing stored that a later unlock would trip on.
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
  kdfParams?: Argon2idParams;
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

  /** Reuses `opened`'s salt and params so `keys` serves the new envelope without a second Argon2id run. */
  private encryptOptionsFor(opened: VaultEnvelope | null): EncryptOptions {
    if (opened?.version === 2 && !envelopeNeedsUpgrade(opened, this.kdfParams)) {
      const { memoryKiB, iterations, parallelism, salt } = opened;
      return { params: { memoryKiB, iterations, parallelism }, salt };
    }
    return { params: this.kdfParams };
  }

  /**
   * Every wallet shares the one vault password. The first wallet sets it
   * and must pass the password policy; a later wallet must reuse it, so
   * the policy check is skipped since a password that opens the vault is
   * the vault password even if it predates the current policy.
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

  /** Throws `VaultKdfError` instead of returning null when an envelope couldn't be checked, so that never reads as a wrong password. */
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

  /** `opens: false` only when the password definitely opens nothing; a check that couldn't run rejects instead. */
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
    source?: unknown;
  }): Promise<WalletSummary> {
    return this.keySession.withSessionLock(async () => {
      const source = checkedWalletSource(req.source);
      const keys = new VaultKeys(req.password);
      const encryptOptions = await this.checkNewWalletPassword(keys, req.password);

      const shapeCheck = validateJWKShape(req.jwk);
      if (!shapeCheck.valid) {
        throw new Error(shapeCheck.reason);
      }

      const address = await deriveAddress(shapeCheck.jwk);
      const wallets = await loadWallets(this.storage);

      // A second row for the same address would fork the activity log and token list, which are keyed by address.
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
        ...(source ? { source } : {}),
      };

      // Re-read since an envelope upgrade may have written while Argon2id ran.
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

  /** At most one `downloadKeyfile` per wallet, so one `downloads` grant can't release two saves. */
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
    const keys = new VaultKeys(req.password);
    const decrypt = () => decryptFromEnvelope(envelope, keys, wallet.id, wallet.address);

    this.keyfileDownloads.get(wallet.id)?.abort();
    const current = new AbortController();
    this.keyfileDownloads.set(wallet.id, current);
    let plaintext: Uint8Array;
    try {
      // Decrypting first means a wrong password fails before the permission prompt, while the popup may still be open.
      plaintext = await decrypt();
      if (!(await downloads.isAllowed())) {
        zeroize(plaintext);
        if (!(await downloads.ensureAllowed(current.signal))) {
          return { ok: false, reason: "permission" };
        }
        plaintext = await decrypt();
      }
    } finally {
      if (this.keyfileDownloads.get(wallet.id) === current) this.keyfileDownloads.delete(wallet.id);
    }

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
    // Recorded here, not by the UI: a save dialog or permission prompt can close the popup before it hears back.
    if (result.ok) await this.confirmWalletBackup({ walletId: wallet.id });
    return result;
  }

  cancelKeyfileDownload(req: { walletId: string }): void {
    this.keyfileDownloads.get(req.walletId)?.abort();
    this.keyfileDownloads.delete(req.walletId);
  }

  async lockWallet(): Promise<void> {
    return this.keySession.withSessionLock(async () => {
      await lockSession(this.storage, this.keySession);
    });
  }

  /** dApp grants and pending approvals are `ApprovalHandler.revokeAllAccess`'s to clear; the background calls both. */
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
    // The backup file stays in the account: a reset is for a forgotten password, and it may be remembered.
    await this.storage.remove(BACKUP_KEY);
    await this.storage.remove(BACKUP_STATE_KEY);
    // Clears Points state too: it's keyed to the wiped wallets and would otherwise hand the next wallet
    // created the old memberships, pending invite code and heartbeat registration.
    await Promise.all(POINTS_STORAGE_KEYS.map((key) => this.storage.remove(key)));
    await saveSession(this.storage, null);
  }

  /**
   * One password is tried against every stored wallet; a mismatch for one
   * wallet fails silently rather than as a per-wallet prompt. Envelopes
   * below the current KDF cost, and those only the password as typed opens,
   * are then re-encrypted under Argon2id from the NFC form, not awaited, so
   * a slow upgrade never delays or fails the unlock.
   */
  async unlockWallet(req: { password: string; onlyIfSessionUnlockedAt?: number | null }): Promise<{ unlockedWalletIds: string[] }> {
    return this.keySession.withSessionLock(async () => {
      // A caller that kept the password (a backup write) unlocks only in the session it began in.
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
            if (error instanceof VaultKdfError) kdfError ??= error;
            continue;
          }
          // A key the keyring refuses leaves only that one wallet locked, rather than failing the whole unlock.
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
        await Promise.allSettled(importedWalletIds.map((walletId) => this.keySession.removeCachedKey(walletId)));
        throw error;
      }
    });
  }

  envelopeUpgradeSettled(): Promise<void> {
    return this.pendingUpgrade;
  }

  /**
   * Rewraps the backup key under the NFC form when only the password as
   * typed opens it, keeping its salt and cost, and reads the new wrap back
   * with a key derived afresh. The backup is then marked changed.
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
   * Writes every re-encrypted envelope in one `local:wallets` set, which
   * chrome.storage applies atomically: a failure anywhere leaves every old
   * envelope in place. Each is verified with a key derived afresh from the
   * password, not the already-held `keys`, to catch a derivation that would
   * come out differently next time and lock the wallet for good. A wallet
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
      // Without a current envelope to share a salt, every upgrade still shares one fresh salt.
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
   * Only `recordActivity: true` refreshes `lastActivityAt`, and only the
   * extension pages' own messages pass it: a connected site's reads and
   * background housekeeping also call this, and counting those would let
   * a polling page keep the vault unlocked past auto-lock.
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

  async getLockSettings(): Promise<LockSettings> {
    return loadLockSettings(this.storage);
  }

  /** Outside this handler's named scope, but kept beside `lockWallet` since both write the same `Session` record. */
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

  async getThemePreference(): Promise<ThemeSettings> {
    return loadThemeSettings(this.storage);
  }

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
