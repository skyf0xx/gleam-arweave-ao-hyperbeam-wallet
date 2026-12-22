import type { WalletSourceScheme } from "@gleam/core";
import { deriveAddress, validateJWKShape } from "@gleam/core/src/keys/jwk.ts";

/**
 * A keyfile one scheme derived from the phrase. Held only until the person
 * picks one; the other is dropped. The phrase itself is already cleared.
 */
export interface PhraseCandidate {
  scheme: WalletSourceScheme;
  /** The wallet number under the phrase. */
  account: number;
  jwk: unknown;
  address: string;
}

/** The wallet number Standard Seeds imports; more accounts are added later from the phrase. */
export const STANDARD_SEEDS_IMPORT_ACCOUNT = 0;

/** Both schemes' wallets for one phrase. `standard` is `null` when the phrase has no key at account 0. */
export interface PhraseCandidates {
  classic: PhraseCandidate;
  standard: PhraseCandidate | null;
}

/** Pairs a derived keyfile with its address. Throws if the worker returned something that isn't a keyfile. */
export async function phraseCandidate(scheme: WalletSourceScheme, account: number, jwk: unknown): Promise<PhraseCandidate> {
  const shape = validateJWKShape(jwk);
  if (!shape.valid) throw new Error(shape.reason);
  return { scheme, account, jwk, address: await deriveAddress(shape.jwk) };
}
