import type { JWKInterface } from "../../models/wallet";
import { verifyRsaPss } from "../../arweave/rsa-pss";
import { checkMnemonic, mnemonicToSeed } from "../mnemonic";
import { nextPrime } from "./next-prime";
import { rsaKeyFromPrimes } from "./rsa-key";
import { startingPoint } from "./starting-point";
import { walletSecret } from "./wallet-secret";

/** Wallet numbers run from 0 to 2^31 - 1. */
export const MAX_STANDARD_SEED_WALLET = 0x7fffffff;

const PRIME_LIMIT = 1n << 2048n;

/**
 * Derives wallet `walletNumber` of a BIP-39 phrase under Permaweb Standard
 * Seeds v1.0 (https://393082964664235.arweave.net/), sections 4 to 8.
 * Throws for an invalid phrase or wallet number; it never substitutes
 * another key. Signs and verifies a message with the key before returning
 * it, as section 9 asks. Takes one to three seconds per wallet in Node.
 */
export async function deriveStandardSeedWallet(
  words: readonly string[],
  passphrase: string,
  walletNumber: number,
): Promise<JWKInterface> {
  if (!Number.isInteger(walletNumber) || walletNumber < 0 || walletNumber > MAX_STANDARD_SEED_WALLET) {
    throw new Error("The wallet number must be a whole number from 0 to 2147483647.");
  }
  if (!(await checkMnemonic(words)).valid) throw new Error("That isn't a valid recovery phrase.");

  const seed = await mnemonicToSeed(words, passphrase);
  const secret = await walletSecret(seed, walletNumber);
  seed.fill(0);
  const starts = [await startingPoint(secret, 0), await startingPoint(secret, 1)];
  secret.fill(0);

  const [p, q] = starts.map((start) => nextPrime(start, PRIME_LIMIT));
  if (!p || !q) throw invalidWallet(walletNumber, "a prime is not below 2^2048");
  const key = rsaKeyFromPrimes(p, q);
  if (!key.valid) throw invalidWallet(walletNumber, key.reason);
  await assertSignsAndVerifies(key.jwk);
  return key.jwk;
}

/** The phrase has no key at this wallet number (about 1 in 32,768 numbers); the spec forbids using a neighbour. */
export class InvalidStandardSeedWalletError extends Error {
  constructor(walletNumber: number, reason: string) {
    super(`Wallet ${walletNumber} is invalid under Permaweb Standard Seeds v1.0: ${reason}.`);
    this.name = "InvalidStandardSeedWalletError";
  }
}

function invalidWallet(walletNumber: number, reason: string): Error {
  return new InvalidStandardSeedWalletError(walletNumber, reason);
}

const SELF_CHECK_MESSAGE = new TextEncoder().encode("Permaweb Standard Seeds v1.0 self-check");

async function assertSignsAndVerifies(jwk: JWKInterface): Promise<void> {
  const { kty, n, e, d, p, q, dp, dq, qi } = jwk;
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty, n, e, d, p, q, dp, dq, qi },
    { name: "RSA-PSS", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "RSA-PSS", saltLength: 32 }, key, SELF_CHECK_MESSAGE));
  if (!(await verifyRsaPss(n, SELF_CHECK_MESSAGE, signature))) {
    throw new Error("The derived key failed its signing check.");
  }
}
