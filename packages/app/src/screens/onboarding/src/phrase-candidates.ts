import type { WalletSource, WalletSourceScheme } from "@gleam/core";
import { deriveAddress, validateJWKShape } from "@gleam/core/src/keys/jwk.ts";

/** A keyfile one scheme derived from the phrase. Held only until the person picks one; the other is dropped. */
export interface PhraseCandidate {
  scheme: WalletSourceScheme;
  /** The wallet number under the phrase. */
  account: number;
  jwk: unknown;
  address: string;
}

/** The Standard Seeds wallet number an import starts on. The confirm step can pick another. */
export const STANDARD_SEEDS_IMPORT_ACCOUNT = 0;

/** Both schemes' wallets for one phrase. `standard` is `null` when the phrase has no key at account 0. */
export interface PhraseCandidates {
  classic: PhraseCandidate;
  standard: PhraseCandidate | null;
  /**
   * The phrase, kept in memory so the confirm step can derive another
   * Standard Seeds account. It goes when the import ends or Back leaves
   * the confirm step, and is never stored.
   */
  words: readonly string[];
}

/** Pairs a derived keyfile with its address. Throws if the worker returned something that isn't a keyfile. */
export async function phraseCandidate(scheme: WalletSourceScheme, account: number, jwk: unknown): Promise<PhraseCandidate> {
  const shape = validateJWKShape(jwk);
  if (!shape.valid) throw new Error(shape.reason);
  return { scheme, account, jwk, address: await deriveAddress(shape.jwk) };
}

/** What the wallet record keeps of how the phrase made `candidate`: never the phrase. */
export function sourceOf(candidate: PhraseCandidate, candidates: PhraseCandidates): WalletSource {
  const source = { scheme: candidate.scheme, account: candidate.account };
  return candidate.scheme === "standard-seeds" && candidates.standard
    ? { ...source, seed: candidates.standard.address }
    : source;
}
