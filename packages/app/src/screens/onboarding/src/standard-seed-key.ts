import { runKeyWorker } from "./run-key-worker";

export interface StandardSeedRequest {
  words: readonly string[];
  passphrase: string;
  walletNumber: number;
}

/** Derives one Permaweb Standard Seeds v1.0 wallet's keyfile. The keyfile stays opaque, as in `phrase-key.ts`. */
export type DeriveStandardSeedKey = (request: StandardSeedRequest, signal: AbortSignal) => Promise<unknown>;

/** Runs the derivation in `standard-seed-key.worker.ts`, a fresh worker per call. */
export const deriveStandardSeedKey: DeriveStandardSeedKey = ({ words, passphrase, walletNumber }, signal) =>
  runKeyWorker(
    () => new Worker(new URL("./standard-seed-key.worker.ts", import.meta.url), { type: "module" }),
    { words: [...words], passphrase, walletNumber },
    signal,
  );
