import { generateMnemonic } from "@gleam/core/src/keys/mnemonic-generate.ts";
import { phraseCandidate, STANDARD_SEEDS_IMPORT_ACCOUNT, type PhraseCandidate } from "./phrase-candidates";
import { KeyWorkerError } from "./run-key-worker";
import type { DeriveStandardSeedKey } from "./standard-seed-key";

/** A phrase Gleam just created and its wallet. The words stay in memory until the person leaves setup, and are never stored. */
export interface NewPhrase {
  words: readonly string[];
  /** Its first Standard Seeds account. */
  wallet: PhraseCandidate;
}

/** About 1 phrase in 32,768 has no key at the first account, so even a second attempt is rare. */
const MAX_ATTEMPTS = 5;

/** Creates a phrase that has a key at the first account. */
export async function createPhrase(derive: DeriveStandardSeedKey, signal: AbortSignal): Promise<NewPhrase> {
  const walletNumber = STANDARD_SEEDS_IMPORT_ACCOUNT;
  for (let attempt = 1; ; attempt++) {
    const words = await generateMnemonic();
    try {
      const jwk = await derive({ words, passphrase: "", walletNumber }, signal);
      return { words, wallet: await phraseCandidate("standard-seeds", walletNumber, jwk) };
    } catch (error) {
      const noKey = error instanceof KeyWorkerError && error.invalidWallet;
      if (!noKey || attempt === MAX_ATTEMPTS) throw error;
    }
  }
}
