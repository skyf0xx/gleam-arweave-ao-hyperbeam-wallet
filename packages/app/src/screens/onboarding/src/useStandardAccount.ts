import { useEffect, useState } from "react";
import { KeyWorkerError } from "./run-key-worker";
import { phraseCandidate, type PhraseCandidate } from "./phrase-candidates";
import type { DeriveStandardSeedKey } from "./standard-seed-key";

export type StandardAccount =
  | { status: "idle" }
  | { status: "deriving" }
  | { status: "ready"; candidate: PhraseCandidate }
  | { status: "no-key" }
  | { status: "failed" };

/** Typing "12" passes through "1"; waiting a moment saves a 1.3 s derivation per keystroke. */
const DERIVE_DELAY_MS = 400;

interface Options {
  words: readonly string[];
  /** `null` while the typed number isn't one. */
  walletNumber: number | null;
  /** The wallet the import already derived, reused for its own number. */
  base: PhraseCandidate | null;
  derive: DeriveStandardSeedKey;
}

/**
 * The Standard Seeds wallet at `walletNumber` under the phrase. A number
 * with no key is its own answer: the caller says so and never moves to a
 * neighbour.
 */
export function useStandardAccount({ words, walletNumber, base, derive }: Options): StandardAccount {
  const [settled, setSettled] = useState<{ walletNumber: number; result: StandardAccount } | null>(null);

  useEffect(() => {
    if (walletNumber === null || !base || walletNumber === base.account) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      derive({ words, passphrase: "", walletNumber }, controller.signal)
        .then((jwk) => phraseCandidate("standard-seeds", walletNumber, jwk))
        .then(
          (candidate) => {
            if (!controller.signal.aborted) setSettled({ walletNumber, result: { status: "ready", candidate } });
          },
          (error: unknown) => {
            if (controller.signal.aborted) return;
            const noKey = error instanceof KeyWorkerError && error.invalidWallet;
            setSettled({ walletNumber, result: { status: noKey ? "no-key" : "failed" } });
          },
        );
    }, DERIVE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [words, walletNumber, base, derive]);

  if (walletNumber === null || !base) return { status: "idle" };
  if (walletNumber === base.account) return { status: "ready", candidate: base };
  return settled?.walletNumber === walletNumber ? settled.result : { status: "deriving" };
}
