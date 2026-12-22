import { useQuery } from "@tanstack/react-query";
import type { ActivityPage, RuntimePort, TokenBalance } from "@gleam/core";
import { DEFAULT_AO_PROCESS_ID } from "@gleam/ui/src/tokens/default-tokens.ts";

/** What an address holds and has done on the network, read before any wallet record exists for it. */
export interface AddressFunds {
  /** Winston. */
  ar: string;
  ao: TokenBalance | null;
  hasBalance: boolean;
  hasActivity: boolean;
}

const isPositive = (atomic: string) => /^\d+$/.test(atomic) && BigInt(atomic) > 0n;

async function readFunds(runtime: RuntimePort, address: string): Promise<AddressFunds> {
  const [ar, tokens, activity] = await Promise.all([
    runtime.send<{ address: string }, string>({ type: "getBalance", payload: { address } }),
    runtime.send<{ address: string }, TokenBalance[]>({ type: "getTokenBalances", payload: { address } }),
    runtime.send<{ address: string }, ActivityPage>({ type: "getActivity", payload: { address } }),
  ]);
  const ao = tokens.find((token) => token.processId === DEFAULT_AO_PROCESS_ID) ?? null;
  // A failed AO read comes back as a zero placeholder. Calling that "no
  // balance" could steer someone to the wrong wallet, so it fails the read.
  if (ao?.available === false) throw new Error("The AO balance couldn't be read.");
  return {
    ar,
    ao,
    hasBalance: isPositive(ar) || tokens.some((token) => token.available !== false && isPositive(token.quantity)),
    hasActivity: activity.entries.length > 0,
  };
}

/** `null` reads nothing. */
export function useAddressFunds(runtime: RuntimePort, address: string | null) {
  return useQuery({
    queryKey: ["onboarding-funds", address],
    queryFn: () => readFunds(runtime, address!),
    enabled: address !== null,
    retry: false,
  });
}

export type WalletChoice = "classic" | "standard-seeds";

const isUsed = (funds: AddressFunds) => funds.hasBalance || funds.hasActivity;

/**
 * Standard Seeds is the recommended scheme only when both addresses were
 * read and neither has a balance or activity. A read that failed leaves
 * the answer unknown, so nothing is recommended.
 */
export function isStandardSeedsRecommended(classic: AddressFunds | undefined, standard: AddressFunds | undefined): boolean {
  return classic !== undefined && standard !== undefined && !isUsed(classic) && !isUsed(standard);
}

/** The wallet to preselect: the recommended one, or the only one that is in use. `null` when the person has to choose. */
export function preselectedWallet(classic: AddressFunds | undefined, standard: AddressFunds | undefined): WalletChoice | null {
  if (!classic || !standard) return null;
  if (isStandardSeedsRecommended(classic, standard)) return "standard-seeds";
  if (isUsed(classic) && !isUsed(standard)) return "classic";
  if (isUsed(standard) && !isUsed(classic)) return "standard-seeds";
  return null;
}
