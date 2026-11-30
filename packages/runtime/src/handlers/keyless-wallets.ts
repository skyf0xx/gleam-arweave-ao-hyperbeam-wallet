import {
  addressFromOwner,
  base64UrlToBytes,
  isAirgapWallet,
  isHardwareWalletMethod,
  isValidArweaveAddress,
  isValidHardwareDevice,
  type HardwareDevice,
  type HardwareWalletMethod,
  type StoragePort,
  type Wallet,
  type WalletSummary,
} from "@gleam/core";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { dappError } from "../dapp-error";
import { ACTIVE_WALLET_ID_KEY } from "../storage-keys";
import { loadWallets, requireWallet, updateWallet } from "../stored-data";
import type { KeySession } from "./key-session";
import { loadActiveWalletId, saveWallets, toSummary } from "./wallet-records";
import { hasVaultPassword, loadSession, lockSession, saveSession } from "./wallet-session";

/** An RSA-4096 modulus, the only key size Arweave addresses are made from. */
const RSA_MODULUS_BYTES = 512;
const HARDWARE_METHOD_NAME: Record<HardwareWalletMethod, string> = {
  keystone: "Keystone",
  ledger: "Ledger",
};
const AIRGAP_WALLET_NAME = "Air-gapped wallet";

/**
 * Adds a wallet whose key lives on a Keystone or Ledger. Only the public
 * key and device details are stored. No password is asked for, so a
 * vault that has one must already be unlocked: otherwise this would add
 * a wallet to a locked Gleam.
 */
export async function addHardwareWallet(
  storage: StoragePort,
  keySession: KeySession,
  req: {
    method: HardwareWalletMethod;
    publicKey: string;
    device: HardwareDevice;
    name?: string;
  },
): Promise<WalletSummary> {
  return keySession.withSessionLock(async () => {
    if (!isHardwareWalletMethod(req.method)) {
      throw new Error(dappError(`"${String(req.method)}" isn't a hardware wallet type.`));
    }
    if (!isValidHardwareDevice(req.device) || req.device.kind !== req.method) {
      throw new Error(userErrorMessage("deviceDetailsMismatch"));
    }
    let modulus: Uint8Array;
    try {
      modulus = base64UrlToBytes(req.publicKey);
    } catch {
      throw new Error(userErrorMessage("deviceKeyEncoding"));
    }
    if (modulus.length !== RSA_MODULUS_BYTES) {
      throw new Error(
        userErrorMessage("deviceKeyLength", { size: modulus.length, expected: RSA_MODULUS_BYTES }),
      );
    }

    // A phone in Airgap mode pairs as a Keystone; only its name and wording differ.
    const airgap = await isAirgapWallet(req);
    const wallets = await loadWallets(storage);
    if (hasVaultPassword(wallets) && (await loadSession(storage, keySession, wallets)) === null) {
      throw new Error(userErrorMessage(airgap ? "unlockBeforeAddingWallet" : "unlockBeforeAddingHardware"));
    }

    const address = await addressFromOwner(req.publicKey);
    const existing = wallets.find((wallet) => wallet.address === address);
    if (existing) {
      throw new Error(userErrorMessage("addressInGleam", { name: existing.name }));
    }

    const sameKind = await Promise.all(
      wallets.map(async (wallet) => wallet.method === req.method && (await isAirgapWallet(wallet)) === airgap),
    );
    const label = airgap ? AIRGAP_WALLET_NAME : HARDWARE_METHOD_NAME[req.method];
    const name = req.name?.trim() || `${label} ${sameKind.filter(Boolean).length + 1}`;
    const now = Date.now();
    const wallet: Wallet = {
      id: crypto.randomUUID(),
      address,
      name,
      method: req.method,
      publicKey: req.publicKey,
      createdAt: now,
      updatedAt: now,
      encryptedKeyfile: null,
      backupConfirmedAt: null,
      device: req.device,
    };

    wallets.push(wallet);
    await saveWallets(storage, wallets);
    await storage.set(ACTIVE_WALLET_ID_KEY, wallet.id);
    // loadSession lists every hardware wallet, so this adds the new one to
    // an unlocked session, or starts one for a vault without a password.
    await loadSession(storage, keySession, wallets);

    return toSummary(wallet);
  });
}

/**
 * Why a keyfile can't be imported for an address a hardware or watch
 * wallet already holds, or null when `existing` is a keyfile wallet.
 */
export async function keylessAddressError(existing: Wallet): Promise<Error | null> {
  const { name } = existing;
  if (existing.method === "watch") return new Error(userErrorMessage("addressInGleamWatch", { name }));
  if (!isHardwareWalletMethod(existing.method)) return null;
  return new Error(userErrorMessage((await isAirgapWallet(existing)) ? "addressAdded" : "addressInGleamHardware", { name }));
}

/**
 * Adds an address to follow, with no key. Like a hardware wallet it asks
 * for no password, so a vault that has one must already be unlocked.
 */
export async function addWatchWallet(
  storage: StoragePort,
  keySession: KeySession,
  req: { address: string; name?: string },
): Promise<WalletSummary> {
  return keySession.withSessionLock(async () => {
    const address = req.address.trim();
    if (!isValidArweaveAddress(address)) {
      throw new Error(userErrorMessage("invalidWatchAddress"));
    }

    const wallets = await loadWallets(storage);
    if (hasVaultPassword(wallets) && (await loadSession(storage, keySession, wallets)) === null) {
      throw new Error(userErrorMessage("unlockBeforeAddingWallet"));
    }
    const existing = wallets.find((wallet) => wallet.address === address);
    if (existing) {
      throw new Error(userErrorMessage("addressInGleam", { name: existing.name }));
    }

    const watchCount = wallets.filter((wallet) => wallet.method === "watch").length;
    const name = req.name?.trim() || `Watched ${watchCount + 1}`;
    const now = Date.now();
    const wallet: Wallet = {
      id: crypto.randomUUID(),
      address,
      name,
      method: "watch",
      publicKey: "",
      createdAt: now,
      updatedAt: now,
      encryptedKeyfile: null,
      backupConfirmedAt: null,
    };

    wallets.push(wallet);
    await saveWallets(storage, wallets);
    await storage.set(ACTIVE_WALLET_ID_KEY, wallet.id);
    await loadSession(storage, keySession, wallets);

    return toSummary(wallet);
  });
}


export async function deleteWallet(storage: StoragePort, keySession: KeySession, req: { walletId: string }): Promise<void> {
  return keySession.withSessionLock(async () => {
    const wallets = await loadWallets(storage);
    const remaining = wallets.filter((wallet) => wallet.id !== req.walletId);
    await saveWallets(storage, remaining);
    try {
      await keySession.removeCachedKey(req.walletId);
    } finally {
      await finishDeleteWallet(storage, keySession, req.walletId, remaining);
    }
  });
}

async function finishDeleteWallet(
  storage: StoragePort,
  keySession: KeySession,
  walletId: string,
  remaining: Wallet[],
): Promise<void> {
  const activeWalletId = await loadActiveWalletId(storage, remaining);
  if (activeWalletId === null) {
    await storage.set(ACTIVE_WALLET_ID_KEY, remaining[0]?.id ?? null);
  }

  const session = await loadSession(storage, keySession, remaining);
  if (session !== null && session.unlockedWalletIds.includes(walletId)) {
    const unlockedWalletIds = session.unlockedWalletIds.filter((id) => id !== walletId);
    if (unlockedWalletIds.length > 0) {
      await saveSession(storage, { ...session, unlockedWalletIds });
    } else {
      await lockSession(storage, keySession);
    }
  }
}

export async function renameWallet(
  storage: StoragePort,
  keySession: KeySession,
  req: { walletId: string; name: string },
): Promise<void> {
  return keySession.withSessionLock(async () => {
    await updateWallet(storage, req.walletId, { name: req.name, updatedAt: Date.now() });
  });
}

/**
 * Records that the user confirmed they backed up this wallet's keyfile.
 * Called by `downloadKeyfile` once the keyfile is saved, never on a
 * cancelled or failed download.
 */
export async function confirmWalletBackup(
  storage: StoragePort,
  keySession: KeySession,
  req: { walletId: string },
): Promise<void> {
  return keySession.withSessionLock(async () => {
    await updateWallet(storage, req.walletId, { backupConfirmedAt: Date.now() });
  });
}

export async function switchWallet(storage: StoragePort, req: { walletId: string }): Promise<void> {
  requireWallet(await loadWallets(storage), req.walletId);
  await storage.set(ACTIVE_WALLET_ID_KEY, req.walletId);
}
