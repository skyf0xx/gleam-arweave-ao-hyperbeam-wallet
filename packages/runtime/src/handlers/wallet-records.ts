import { isValidWalletSource, type StoragePort, type Wallet, type WalletSource, type WalletSummary } from "@gleam/core";
import { dappError } from "../dapp-error";
import { ACTIVE_WALLET_ID_KEY, WALLETS_KEY } from "../storage-keys";

/** A phrase import's source from the popup, or `undefined` for none. Anything else is refused. */
export function checkedWalletSource(source: unknown): WalletSource | undefined {
  if (source === undefined) return undefined;
  if (!isValidWalletSource(source)) throw new Error(dappError("The wallet source isn't a valid scheme and account number."));
  return source;
}

export function toSummary(wallet: Wallet): WalletSummary {
  return {
    id: wallet.id,
    address: wallet.address,
    name: wallet.name,
    method: wallet.method,
    publicKey: wallet.publicKey,
    createdAt: wallet.createdAt,
    updatedAt: wallet.updatedAt,
    backupConfirmedAt: wallet.backupConfirmedAt,
    ...(wallet.source ? { source: wallet.source } : {}),
    ...(wallet.device ? { device: wallet.device } : {}),
  };
}

export async function saveWallets(storage: StoragePort, wallets: Wallet[]): Promise<void> {
  await storage.set(WALLETS_KEY, wallets);
}

export async function loadActiveWalletId(
  storage: StoragePort,
  wallets: Wallet[],
): Promise<string | null> {
  const raw = await storage.get<unknown>(ACTIVE_WALLET_ID_KEY);
  if (typeof raw !== "string") return null;
  // Range-check against the currently valid wallet set — a stale id
  // pointing at a deleted/malformed wallet is dropped, not trusted.
  return wallets.some((wallet) => wallet.id === raw) ? raw : null;
}
