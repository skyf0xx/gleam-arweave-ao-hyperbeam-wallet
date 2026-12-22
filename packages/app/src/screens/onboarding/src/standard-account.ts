import { standardSeedOf, type WalletSummary } from "@gleam/core";

/** The highest Standard Seeds wallet number: the path's hardened index. */
export const MAX_WALLET_NUMBER = 0x7fffffff;

/** People count accounts from 1, as PermawebOS does; wallet numbers start at 0. */
export const accountNumberOf = (walletNumber: number): number => walletNumber + 1;

export type AccountInput = { kind: "empty" } | { kind: "invalid" } | { kind: "valid"; walletNumber: number };

/** Reads the account number a person typed. */
export function parseAccountInput(text: string): AccountInput {
  const trimmed = text.trim();
  if (trimmed === "") return { kind: "empty" };
  if (!/^\d{1,10}$/.test(trimmed)) return { kind: "invalid" };
  const account = Number(trimmed);
  if (account < 1 || account > accountNumberOf(MAX_WALLET_NUMBER)) return { kind: "invalid" };
  return { kind: "valid", walletNumber: account - 1 };
}

/** The wallet numbers Gleam already holds from the phrase whose wallet number 0 is `seed`. */
export function heldWalletNumbers(wallets: readonly WalletSummary[], seed: string): ReadonlySet<number> {
  return new Set(wallets.flatMap((wallet) => (standardSeedOf(wallet) === seed ? [wallet.source!.account] : [])));
}

export function lowestFreeWalletNumber(held: ReadonlySet<number>): number {
  let walletNumber = 0;
  while (held.has(walletNumber)) walletNumber += 1;
  return walletNumber;
}
