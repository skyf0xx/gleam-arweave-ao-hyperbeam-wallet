import {
  backupPasskeysOf,
  base64UrlToBytes,
  bodyMatchesHeader,
  createSerializer,
  decodeBackupBody,
  decodeBackupFile,
  encodeBackupBody,
  encodeBackupFile,
  MAX_BACKUP_DEVICES,
  mergeBackupDevices,
  newBackupId,
  planPull,
  readBackupData,
  unwrapWithPasskey,
  writeBackupData,
  type BackupBody,
  type BackupFile,
  type BackupHeader,
  type BackupData,
  type BackupDevice,
  type BackupStatus,
  type CloudFilePort,
  type SessionKeyStorePort,
  type StoragePort,
  type VaultEnvelopeV2,
} from "@gleam/core";
import {
  importBackupKey,
  KeyringLockedError,
  mintBackupKey,
  openBackup,
  unwrapBackupKey,
  VaultKdfError,
  wrapBackupKey,
  zeroize,
  DEFAULT_ARGON2ID_PARAMS,
  envelopeNeedsUpgrade,
  type EncryptOptions,
} from "@gleam/core/signer";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { dappError } from "../dapp-error";
import { BACKUP_KEY, BACKUP_STATE_KEY, WALLETS_KEY } from "../storage-keys";
import { mergePulled } from "./backup-merge";
import { loadWallets } from "../stored-data";
import { loadAirgapMode } from "./airgap";
import { loadBackupKey, loadBackupState, updateBackupState, type BackupState, type StoredBackupKey } from "./backup-state";
import { openSessionUnlockedAt, type KeySession } from "./key-session";

type Bytes = Uint8Array<ArrayBuffer>;

export const PULL_EVERY_MS = 5 * 60_000;
const MAX_WRITE_ATTEMPTS = 3;

export interface BackupVault {
  checkVaultPassword(req: { password: string }): Promise<void>;
  unlockWallet(req: { password: string; onlyIfSessionUnlockedAt?: number | null }): Promise<{ unlockedWalletIds: string[] }>;
}

export interface BackupHandlerDeps {
  storage: StoragePort;
  sessionKeys: SessionKeyStorePort;
  cloudFile: CloudFilePort | undefined;
  vault: BackupVault;
  session: Pick<KeySession, "withSessionLock" | "isVaultLocked">;
  lock: () => Promise<void>;
  now?: () => number;
}

export type RestoreRequest = { password: string } | { credentialId: string; prfOutput: string };

export interface FoundBackup {
  found: boolean;
  passkeys: { credentialId: string; prfSalt: string }[];
}

type WriteOutcome = "written" | "current" | "off" | "locked" | "signIn" | "missing" | "otherPassword";

interface WriteOptions {
  interactive: boolean;
  /** Drops every other device's copy instead of merging them in. */
  alone?: boolean;
  /** When set, a pulled wallet's key loads with it instead of locking. */
  password?: string;
}

export class BackupHandler {
  private readonly storage: StoragePort;
  private readonly sessionKeys: SessionKeyStorePort;
  private readonly cloudFile: CloudFilePort | undefined;
  private readonly vault: BackupVault;
  private readonly session: BackupHandlerDeps["session"];
  private readonly lock: () => Promise<void>;
  private readonly now: () => number;
  private lastPullAt = Number.NEGATIVE_INFINITY;
  /** Serializes cloud operations: two writes racing would each drop what the other read. */
  private readonly inTurn = createSerializer();
  /** Set when a pull adds a wallet whose key loads only at the next unlock. Read under `inTurn`. */
  private pulledKeyfileWallet = false;

  constructor({ storage, sessionKeys, cloudFile, vault, session, lock, now = Date.now }: BackupHandlerDeps) {
    this.storage = storage;
    this.sessionKeys = sessionKeys;
    this.cloudFile = cloudFile;
    this.vault = vault;
    this.session = session;
    this.lock = lock;
    this.now = now;
  }

  async status(): Promise<BackupStatus> {
    const provider = this.cloudFile?.provider ?? null;
    const state = provider && (await loadBackupKey(this.storage)) ? await loadBackupState(this.storage) : null;
    if (!state) return { provider, enabled: false, lastBackupAt: null, problem: null };
    return { provider, enabled: true, lastBackupAt: state.lastWriteAt, problem: state.problem };
  }

  /**
   * Joins a backup already in the account that this password opens. Refuses
   * one it can't open, since it may be another vault's only copy. A file
   * that isn't a backup at all is replaced instead.
   */
  async setUp(req: { password: string }): Promise<BackupStatus> {
    const cloud = this.requireCloud();
    if ((await loadAirgapMode(this.storage)).enabled) throw new Error(userErrorMessage("backupUnavailable"));
    await this.vault.checkVaultPassword(req);
    await this.inTurn(async () => {
      await this.signIn(cloud);
      const remote = await cloud.read();
      const file = remote ? decodeBackupFile(remote.bytes) : null;
      const joined = file ? await this.joinBackup(file, req.password) : null;
      if (file && !joined) throw new Error(userErrorMessage("backupOtherPassword"));
      const stored = joined ?? (await this.newBackup(req.password));
      const previous = await loadBackupState(this.storage);
      await this.storage.setMany({
        [BACKUP_KEY]: stored,
        [BACKUP_STATE_KEY]: {
          writer: previous?.writer ?? newBackupId(),
          lastWriteAt: null,
          dirtyAt: this.now(),
          problem: null,
        } satisfies BackupState,
      });
    });
    await this.write({ interactive: true, password: req.password });
    return this.status();
  }

  async syncNow(): Promise<BackupStatus> {
    const outcome = await this.write({ interactive: true });
    if (outcome === "off") throw new Error(userErrorMessage("backupUnavailable"));
    if (outcome === "signIn") throw new Error(userErrorMessage("backupSignInNeeded"));
    return this.status();
  }

  async markChanged(): Promise<void> {
    await updateBackupState(this.storage, (state) => ({ ...state, dirtyAt: this.now() }));
  }

  /** No UI: does nothing while an unresolved problem stands or Gleam is locked. A change stays recorded for the next call. */
  async sync({ pull = false }: { pull?: boolean } = {}): Promise<void> {
    const state = await loadBackupState(this.storage);
    if (!state || state.problem !== null) return;
    if (state.dirtyAt === null && !pull && this.now() - this.lastPullAt < PULL_EVERY_MS) return;
    if (await this.session.isVaultLocked()) return;
    await this.write({ interactive: false });
  }

  /** Leaves the file, which other devices may still share. Keeps the sign-in too; revoking it would sign those devices out. */
  async stopSyncing(): Promise<BackupStatus> {
    await this.inTurn(async () => {
      await this.storage.remove(BACKUP_KEY);
      await this.storage.remove(BACKUP_STATE_KEY);
      await this.sessionKeys.removeBackupKey();
    });
    return this.status();
  }

  async deleteBackup(): Promise<BackupStatus> {
    const cloud = this.requireCloud();
    await this.inTurn(async () => {
      await this.signIn(cloud);
      await cloud.remove();
      await cloud.revoke();
      await this.storage.remove(BACKUP_KEY);
      await this.storage.remove(BACKUP_STATE_KEY);
      await this.sessionKeys.removeBackupKey();
    });
    return this.status();
  }

  async find(): Promise<FoundBackup> {
    const cloud = this.requireCloud();
    return this.inTurn(async () => {
      await this.signIn(cloud);
      const remote = await cloud.read();
      const file = remote && decodeBackupFile(remote.bytes);
      if (!file) return { found: false, passkeys: [] };
      return { found: true, passkeys: (file.header.passkeys ?? []).map(({ credentialId, prfSalt }) => ({ credentialId, prfSalt })) };
    });
  }

  /** `unlockedWalletIds` is empty when the backup restored but its wallets are under another password; the vault is then there, locked. */
  async restore(req: RestoreRequest): Promise<{ unlockedWalletIds: string[] }> {
    const cloud = this.requireCloud();
    const password = await this.inTurn(async () => {
      if (!(await this.vaultIsEmpty())) throw dappError("A backup restores only onto an empty vault.");
      await this.signIn(cloud);
      const remote = await cloud.read();
      if (!remote) throw new Error(userErrorMessage("backupFileMissing"));
      const file = decodeBackupFile(remote.bytes);
      if (!file) throw new Error(userErrorMessage("backupFileCorrupt"));
      const { backupId, wrapped } = file.header;
      const password = "password" in req ? req.password : await passkeyPassword(file.header, req);

      const raw = await unwrapBackupKey(wrapped, password, backupId).catch((error: unknown) => {
        if (error instanceof VaultKdfError) throw error;
        throw new Error(userErrorMessage("password" in req ? "backupWrongPassword" : "passkeyFailed"));
      });
      let body: BackupBody | null;
      try {
        body = decodeBackupBody(await openBackup(await importBackupKey(raw), file.sealed, backupId));
      } catch {
        body = null;
      } finally {
        zeroize(raw);
      }
      if (!body || !bodyMatchesHeader(body, file.header)) throw new Error(userErrorMessage("backupFileCorrupt"));

      // Re-checked under the wallet-add lock: one may have been added while the backup was opening.
      await this.session.withSessionLock(async () => {
        if (!(await this.vaultIsEmpty())) throw dappError("A backup restores only onto an empty vault.");
        try {
          await writeBackupData(this.storage, mergeBackupDevices(body.devices));
        } catch {
          throw new Error(userErrorMessage("backupFileCorrupt"));
        }
        await this.storage.setMany({
          [BACKUP_KEY]: { backupId, wrapped } satisfies StoredBackupKey,
          [BACKUP_STATE_KEY]: { writer: newBackupId(), lastWriteAt: null, dirtyAt: this.now(), problem: null } satisfies BackupState,
        });
      });
      return password;
    });

    const unlocked = await this.vault.unlockWallet({ password }).catch(() => ({ unlockedWalletIds: [] }));
    // `alone` drops the copies of installs that are gone; one still in use adds its own back on its next write.
    await this.write({ interactive: true, alone: true }).catch((error: unknown) => {
      console.error("The first backup after a restore failed; the next change retries it.", error);
    });
    return unlocked;
  }

  // Counts raw records, not valid wallets: a record today's guard rejects may still hold a key a restore would overwrite.
  private async vaultIsEmpty(): Promise<boolean> {
    const wallets = await this.storage.get<unknown>(WALLETS_KEY);
    return !(Array.isArray(wallets) && wallets.length > 0);
  }

  private requireCloud(): CloudFilePort {
    if (!this.cloudFile) throw new Error(userErrorMessage("backupUnavailable"));
    return this.cloudFile;
  }

  private async signIn(cloud: CloudFilePort): Promise<void> {
    if (!(await cloud.signIn(true))) throw new Error(userErrorMessage("backupSignInNeeded"));
  }

  private async joinBackup(file: BackupFile, password: string): Promise<StoredBackupKey | null> {
    const { backupId, wrapped } = file.header;
    let raw: Bytes;
    try {
      raw = await unwrapBackupKey(wrapped, password, backupId);
    } catch {
      return null;
    }
    try {
      await this.sessionKeys.importBackupKey(raw);
    } finally {
      zeroize(raw);
    }
    return { backupId, wrapped };
  }

  private async newBackup(password: string): Promise<StoredBackupKey> {
    const backupId = newBackupId();
    const raw = mintBackupKey();
    try {
      await this.sessionKeys.importBackupKey(raw);
      return { backupId, wrapped: await wrapBackupKey(raw, password, backupId, await this.vaultEncryptOptions()) };
    } finally {
      zeroize(raw);
    }
  }

  /**
   * Reuses a stored wallet's envelope salt and cost. The key an unlock
   * derives then opens the backup key too, with no second Argon2id run.
   * Only an envelope already at the current cost is reused. Copying a
   * weaker one would wrap the backup key below the current cost.
   */
  private async vaultEncryptOptions(): Promise<EncryptOptions> {
    const envelope = (await loadWallets(this.storage))
      .map((wallet) => wallet.encryptedKeyfile)
      .find((candidate): candidate is VaultEnvelopeV2 => candidate?.version === 2);
    if (envelope && !envelopeNeedsUpgrade(envelope)) {
      const { memoryKiB, iterations, parallelism, salt } = envelope;
      return { params: { memoryKiB, iterations, parallelism }, salt };
    }
    return { params: DEFAULT_ARGON2ID_PARAMS };
  }

  /**
   * The file has no conditional write. A concurrent install can replace
   * this one's copy, so each write reads the file back, merges, and
   * writes again when its copy isn't there. A wallet a pull added has no
   * key loaded. Afterward Gleam locks, or re-unlocks with `password` if
   * the session the write started in is still open. This waits for the
   * write either way, since a lock would drop the backup key it seals with.
   */
  private async write({ password, ...options }: WriteOptions): Promise<WriteOutcome> {
    const startedUnlockedAt = await openSessionUnlockedAt(this.storage);
    let pulledKeyfileWallet = false;
    try {
      return await this.inTurn(async () => {
        this.pulledKeyfileWallet = false;
        try {
          return await this.writeInTurn(options);
        } finally {
          pulledKeyfileWallet = this.pulledKeyfileWallet;
        }
      });
    } finally {
      if (pulledKeyfileWallet) {
        const unlocked =
          password !== undefined &&
          (await this.vault.unlockWallet({ password, onlyIfSessionUnlockedAt: startedUnlockedAt })).unlockedWalletIds.length > 0;
        if (!unlocked) await this.lock();
      }
    }
  }

  private async writeInTurn({ interactive, alone = false }: Omit<WriteOptions, "password">): Promise<WriteOutcome> {
    const cloud = this.cloudFile;
    const stored = await loadBackupKey(this.storage);
    const state = await loadBackupState(this.storage);
    if (!cloud || !stored || !state || (await loadAirgapMode(this.storage)).enabled) return "off";

    for (let attempt = 1; ; attempt += 1) {
      const startedAt = this.now();
      const retry = attempt > 1;
      let outcome: WriteOutcome;
      let kept: boolean;
      try {
        // A retry keeps other installs' copies even after a restore (`alone`).
        outcome = await this.writeOnce(cloud, stored, state, { interactive, alone: alone && !retry, force: retry, startedAt });
        kept = outcome !== "written" || (await this.ownCopyKept(cloud, stored, state.writer, startedAt));
      } catch (error) {
        if (error instanceof KeyringLockedError) return "locked";
        throw error;
      }
      if (outcome !== "written") return outcome;
      if (!kept && attempt < MAX_WRITE_ATTEMPTS) continue;

      await updateBackupState(this.storage, (current) => ({
        ...current,
        lastWriteAt: startedAt,
        problem: null,
        dirtyAt: !kept ? this.now() : current.dirtyAt !== null && current.dirtyAt > startedAt ? current.dirtyAt : null,
      }));
      return "written";
    }
  }

  private async writeOnce(
    cloud: CloudFilePort,
    stored: StoredBackupKey,
    state: BackupState,
    { interactive, alone, force, startedAt }: { interactive: boolean; alone: boolean; force: boolean; startedAt: number },
  ): Promise<WriteOutcome> {
    if (!(await cloud.signIn(interactive))) return this.stopped("signIn");
    const remote = await cloud.read();
    if (!remote && state.lastWriteAt !== null && !interactive) return this.stopped("missing");
    // Another vault's backup, under a different password, is never written over: it may be that vault's only copy.
    const remoteFile = remote ? decodeBackupFile(remote.bytes) : null;
    if (remoteFile && remoteFile.header.backupId !== stored.backupId) {
      if (interactive) throw new Error(userErrorMessage("backupOtherPassword"));
      return this.stopped("otherPassword");
    }

    const { [state.writer]: own, ...others } = remote && !alone ? await this.devicesIn(remote.bytes, stored) : {};
    const { add, removed } = planPull(await readBackupData(this.storage), own, Object.values(others));
    const pulled = await this.addPulled(add, stored.backupId);
    if (pulled === null) return "off";
    this.lastPullAt = startedAt;
    if (!pulled && !interactive && !force && state.dirtyAt === null && own !== undefined) return "current";

    const mine: BackupDevice = { updatedAt: startedAt, data: await readBackupData(this.storage) };
    if (Object.keys(removed).length > 0) mine.removed = removed;
    const devices = { ...newestDevices(others, MAX_BACKUP_DEVICES - 1), [state.writer]: mine };
    const stamp = { v: 1, backupId: stored.backupId, updatedAt: startedAt, writer: state.writer } as const;
    const sealed = await this.sessionKeys.sealBackup(encodeBackupBody({ ...stamp, devices }), stored.backupId);
    if ((await loadAirgapMode(this.storage)).enabled) return "off";
    await cloud.write(encodeBackupFile({ header: { ...stamp, wrapped: stored.wrapped, passkeys: backupPasskeysOf(devices) }, sealed }));
    return "written";
  }

  /** A file that is gone or became another backup counts as kept. The next write deals with it, not a retry fighting a delete. */
  private async ownCopyKept(cloud: CloudFilePort, stored: StoredBackupKey, writer: string, startedAt: number): Promise<boolean> {
    const back = await cloud.read();
    const file = back && decodeBackupFile(back.bytes);
    if (!file || file.header.backupId !== stored.backupId) return true;
    return (await this.devicesIn(back.bytes, stored))[writer]?.updatedAt === startedAt;
  }

  private async stopped(problem: NonNullable<BackupStatus["problem"]>): Promise<WriteOutcome> {
    await updateBackupState(this.storage, (state) => ({ ...state, problem }));
    return problem;
  }

  /** Returns null when the vault no longer uses `backupId` (a reset or new setup since this write began). */
  private async addPulled(add: BackupData, backupId: string): Promise<boolean | null> {
    return this.session.withSessionLock(async () => {
      const current = await loadBackupKey(this.storage);
      if (current?.backupId !== backupId) return null;
      const merged = await mergePulled(this.storage, add);
      if (merged.keyfileWallet) this.pulledKeyfileWallet = true;
      return merged.added;
    });
  }

  private async devicesIn(bytes: Uint8Array, stored: StoredBackupKey): Promise<Record<string, BackupDevice>> {
    const file = decodeBackupFile(bytes);
    if (!file || file.header.backupId !== stored.backupId) return {};
    let body: BackupBody | null;
    try {
      body = decodeBackupBody(await this.sessionKeys.openBackup(file.sealed, stored.backupId));
    } catch (error) {
      if (error instanceof KeyringLockedError) throw error;
      return {};
    }
    if (!body || !bodyMatchesHeader(body, file.header)) return {};
    return body.devices;
  }
}

function newestDevices(devices: Record<string, BackupDevice>, count: number): Record<string, BackupDevice> {
  return Object.fromEntries(
    Object.entries(devices)
      .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
      .slice(0, count),
  );
}

async function passkeyPassword(header: BackupHeader, answer: { credentialId: string; prfOutput: string }): Promise<string> {
  const passkey = header.passkeys?.find((candidate) => candidate.credentialId === answer.credentialId);
  if (!passkey) throw new Error(userErrorMessage("passkeyWrongCredential"));
  let prfOutput: Bytes;
  try {
    prfOutput = base64UrlToBytes(answer.prfOutput);
  } catch {
    throw new Error(userErrorMessage("passkeyUnexpectedSecret"));
  }
  try {
    return await unwrapWithPasskey(passkey, prfOutput, passkey.credentialId);
  } finally {
    zeroize(prfOutput);
  }
}
