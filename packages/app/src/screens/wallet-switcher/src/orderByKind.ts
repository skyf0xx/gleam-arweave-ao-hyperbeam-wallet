import { standardSeedOf, type WalletSummary } from "@gleam/core";

const KIND_RANK: Record<WalletSummary["method"], number> = {
  jwk: 0,
  ethereum: 0,
  ledger: 1,
  keystone: 1,
  watch: 2,
};

export function orderByKind(wallets: WalletSummary[]): WalletSummary[] {
  return [...wallets].sort((a, b) => KIND_RANK[a.method] - KIND_RANK[b.method]);
}

/**
 * Moves the accounts of one Standard Seeds phrase up to where its first
 * account appears, in account order. Everything else keeps its place.
 */
export function groupSeedAccounts(wallets: WalletSummary[]): WalletSummary[] {
  const groups = new Map<string, WalletSummary[]>();
  for (const wallet of wallets) {
    const seed = standardSeedOf(wallet);
    if (seed !== undefined) groups.set(seed, [...(groups.get(seed) ?? []), wallet]);
  }
  return wallets.flatMap((wallet) => {
    const seed = standardSeedOf(wallet);
    if (seed === undefined) return [wallet];
    const group = groups.get(seed);
    if (!group) return [];
    groups.delete(seed);
    return [...group].sort((a, b) => a.source!.account - b.source!.account);
  });
}
