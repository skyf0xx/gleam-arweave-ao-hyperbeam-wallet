import {
  deriveStandardSeedWallet,
  InvalidStandardSeedWalletError,
  MAX_STANDARD_SEED_WALLET,
} from "@gleam/core/src/keys/standard-seeds/index.ts";
import { isFromOwner, isPhraseWords } from "./key-worker-guards";
import type { StandardSeedRequest } from "./standard-seed-key";

export function isStandardSeedRequest(data: unknown): data is StandardSeedRequest {
  if (typeof data !== "object" || data === null) return false;
  const { words, passphrase, walletNumber } = data as Record<string, unknown>;
  return (
    isPhraseWords(words) &&
    typeof passphrase === "string" &&
    Number.isInteger(walletNumber) &&
    (walletNumber as number) >= 0 &&
    (walletNumber as number) <= MAX_STANDARD_SEED_WALLET
  );
}

/**
 * Derives a Permaweb Standard Seeds v1.0 wallet off the UI thread: the
 * prime search takes a second or more. One wallet per worker; the client
 * terminates it after the reply, which drops every intermediate value.
 */
self.onmessage = async (event: MessageEvent<unknown>) => {
  if (!isFromOwner(event)) return;
  if (!isStandardSeedRequest(event.data)) {
    self.postMessage({ ok: false, error: "That isn't a recovery phrase and wallet number." });
    return;
  }
  const { words, passphrase, walletNumber } = event.data;
  try {
    const jwk = await deriveStandardSeedWallet(words, passphrase, walletNumber);
    self.postMessage({ ok: true, jwk });
  } catch (error) {
    self.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      invalidWallet: error instanceof InvalidStandardSeedWalletError,
    });
  }
};
