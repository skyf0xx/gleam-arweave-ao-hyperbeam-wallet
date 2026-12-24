import { generateMnemonic } from "@gleam/core/src/keys/mnemonic-generate.ts";
import { phraseCandidate, STANDARD_SEEDS_IMPORT_ACCOUNT, type PhraseCandidate } from "./phrase-candidates";
import { KeyWorkerError } from "./run-key-worker";
import type { DeriveStandardSeedKey } from "./standard-seed-key";

/** A phrase Gleam just created. Held in memory until its wallet is saved or the person leaves, and never stored. */
export interface NewPhrase {
  words: readonly string[];
  /** The address of its first Standard Seeds account. */
  address: string;
}

/** About 1 phrase in 32,768 has no key at the first account, so even a second attempt is rare. */
const MAX_ATTEMPTS = 5;

/** Creates a phrase that has a key at the first account. */
export async function createPhrase(derive: DeriveStandardSeedKey, signal: AbortSignal): Promise<NewPhrase> {
  for (let attempt = 1; ; attempt++) {
    const words = await generateMnemonic();
    try {
      return { words, address: (await firstAccount(words, derive, signal)).address };
    } catch (error) {
      const noKey = error instanceof KeyWorkerError && error.invalidWallet;
      if (!noKey || attempt === MAX_ATTEMPTS) throw error;
    }
  }
}

/** Derives the wallet from the words the person entered, and throws unless it is the one `phrase` was created with. */
export async function confirmPhrase(
  entered: readonly string[],
  phrase: NewPhrase,
  derive: DeriveStandardSeedKey,
  signal: AbortSignal,
): Promise<PhraseCandidate> {
  const candidate = await firstAccount(entered, derive, signal);
  if (candidate.address !== phrase.address) throw new Error("The entered phrase gives a different wallet.");
  return candidate;
}

async function firstAccount(words: readonly string[], derive: DeriveStandardSeedKey, signal: AbortSignal): Promise<PhraseCandidate> {
  const walletNumber = STANDARD_SEEDS_IMPORT_ACCOUNT;
  return phraseCandidate("standard-seeds", walletNumber, await derive({ words, passphrase: "", walletNumber }, signal));
}
