import type { WalletSummary } from "@gleam/core";

// Wallets that sign in the browser, then hardware, then the ones that can't sign.
const KIND_RANK: Record<WalletSummary["method"], number> = {
  jwk: 0,
  ethereum: 0,
  ledger: 1,
  keystone: 1,
  watch: 2,
};

/** Orders an already sorted list by kind, keeping its order within each kind. */
export function orderByKind(wallets: WalletSummary[]): WalletSummary[] {
  return [...wallets].sort((a, b) => KIND_RANK[a.method] - KIND_RANK[b.method]);
}
