import { isKeylessWalletMethod, isValidWallet, pulledItemId, type BackupData, type StoragePort, type Wallet } from "@gleam/core";
import { updateStored } from "../storage-update";
import { WALLETS_KEY } from "../storage-keys";

export interface MergedPull {
  /** Whether anything was added. */
  added: boolean;
  /** Whether an added wallet has a key, which loads only at the next unlock. */
  keyfileWallet: boolean;
}

/**
 * Adds what `planPull` found to storage, each key merged with its value at
 * write time, so an item that landed here since the plan isn't added twice.
 */
export async function mergePulled(storage: StoragePort, add: BackupData): Promise<MergedPull> {
  let added = false;
  const merge = async (key: string, items: unknown[]): Promise<unknown[]> => {
    let fresh: unknown[] = [];
    await updateStored<unknown[]>(storage, key, (current) => {
      const existing = Array.isArray(current) ? current : [];
      const known = new Set(existing.map((item) => pulledItemId(key, item)));
      fresh = items.filter((item) => !known.has(pulledItemId(key, item)));
      return fresh.length > 0 ? [...existing, ...fresh] : undefined;
    });
    if (fresh.length > 0) added = true;
    return fresh;
  };
  const { [WALLETS_KEY]: wallets, ...rest } = add;
  let keyfileWallet = false;
  if (Array.isArray(wallets)) {
    const pulled = (await merge(WALLETS_KEY, wallets.filter(isValidWallet))) as Wallet[];
    keyfileWallet = pulled.some((wallet) => !isKeylessWalletMethod(wallet.method));
  }
  for (const [key, items] of Object.entries(rest)) if (Array.isArray(items)) await merge(key, items);
  return { added, keyfileWallet };
}
