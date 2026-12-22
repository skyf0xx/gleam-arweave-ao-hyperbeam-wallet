import { describe, expect, it } from "vitest";
import { base64UrlToBytes } from "../../vault/base64";
import { bigIntFromBytes } from "./big-int";
import { rsaKeyFromPrimes } from "./rsa-key";
import { STANDARD_SEED_VECTORS } from "./vectors";

const vector = STANDARD_SEED_VECTORS.find((entry) => entry.keyfile)!;
const p = bigIntFromBytes(base64UrlToBytes(vector.keyfile!.p!));
const q = bigIntFromBytes(base64UrlToBytes(vector.keyfile!.q!));

describe("rsaKeyFromPrimes", () => {
  it("builds the keyfile in the spec's field order", () => {
    const key = rsaKeyFromPrimes(p, q);
    expect(key.valid && JSON.stringify(key.jwk)).toBe(JSON.stringify(vector.keyfile));
  });

  it("refuses equal primes", () => {
    expect(rsaKeyFromPrimes(p, p)).toEqual({ valid: false, reason: "the two primes are equal" });
  });

  it("refuses a prime whose predecessor 65537 divides", () => {
    const reason = "a prime's predecessor shares a factor with the public exponent";
    expect(rsaKeyFromPrimes(65537n * 2n + 1n, q)).toEqual({ valid: false, reason });
    expect(rsaKeyFromPrimes(p, 65537n * 4n + 1n)).toEqual({ valid: false, reason });
  });

  it("refuses primes within 2^1948 of each other", () => {
    expect(rsaKeyFromPrimes(p, p + (1n << 1948n))).toEqual({ valid: false, reason: "the primes are too close together" });
  });

  it("refuses a private exponent at or below 2^2048", () => {
    // With q = 3, lcm(p - 1, q - 1) = p - 1 < 2^2048 bounds d.
    expect(rsaKeyFromPrimes(p, 3n)).toEqual({ valid: false, reason: "the private exponent is too small" });
  });
});
