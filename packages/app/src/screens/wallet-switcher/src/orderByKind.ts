import type { WalletSummary } from "@gleam/core";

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
