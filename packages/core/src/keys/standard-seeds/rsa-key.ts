import type { JWKInterface } from "../../models/wallet";
import { bytesToBase64Url } from "../../vault/base64";
import { bigIntToBytes, gcd, modInverse } from "./big-int";

const E = 65537n;
const MODULUS_BYTES = 512;
const MIN_PRIME_DISTANCE = 1n << 1948n;
const MIN_PRIVATE_EXPONENT = 1n << 2048n;

export type RsaKeyResult = { valid: true; jwk: JWKInterface } | { valid: false; reason: string };

const base64Url = (value: bigint, length?: number) => bytesToBase64Url(bigIntToBytes(value, length));

/**
 * Section 8: the RSA-4096 key from p and q, in that order, or the rule
 * that makes the wallet invalid. The JWK's fields are in the section's
 * order, which its keyfile hash depends on.
 */
export function rsaKeyFromPrimes(p: bigint, q: bigint): RsaKeyResult {
  if (p === q) return { valid: false, reason: "the two primes are equal" };
  // e is prime, so p - 1 shares a factor with it only when e divides it.
  if ((p - 1n) % E === 0n || (q - 1n) % E === 0n) {
    return { valid: false, reason: "a prime's predecessor shares a factor with the public exponent" };
  }
  if ((p > q ? p - q : q - p) <= MIN_PRIME_DISTANCE) return { valid: false, reason: "the primes are too close together" };
  const lambda = ((p - 1n) * (q - 1n)) / gcd(p - 1n, q - 1n);
  const d = modInverse(E, lambda);
  if (d <= MIN_PRIVATE_EXPONENT) return { valid: false, reason: "the private exponent is too small" };
  return {
    valid: true,
    jwk: {
      kty: "RSA",
      n: base64Url(p * q, MODULUS_BYTES),
      e: base64Url(E),
      d: base64Url(d),
      p: base64Url(p),
      q: base64Url(q),
      dp: base64Url(d % (p - 1n)),
      dq: base64Url(d % (q - 1n)),
      qi: base64Url(modInverse(q, p)),
    },
  };
}
