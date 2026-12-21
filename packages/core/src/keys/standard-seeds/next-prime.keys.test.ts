import { describe, expect, it } from "vitest";
import { nextPrime } from "./next-prime";

const LIMIT = 1n << 64n;

describe("nextPrime", () => {
  it("skips an odd start that is itself prime", () => {
    expect(nextPrime(13n, LIMIT)).toBe(17n);
  });

  it("skips start + 1 after an even start, even when it is prime", () => {
    expect(nextPrime(10n, LIMIT)).toBe(13n);
    expect(nextPrime(14n, LIMIT)).toBe(17n);
  });

  it("returns a sieve prime itself", () => {
    expect(nextPrime(1n, LIMIT)).toBe(3n);
    expect(nextPrime(65519n, LIMIT)).toBe(65521n);
  });

  it("rejects a product of two primes above the sieve", () => {
    // 4295229443 is 65537 * 65539.
    expect(nextPrime(4295229441n, LIMIT)).toBe(4295229487n);
  });

  it("accepts a large prime", () => {
    // 2^89 - 1 is a Mersenne prime.
    expect(nextPrime((1n << 89n) - 3n, LIMIT << 64n)).toBe((1n << 89n) - 1n);
  });

  it("returns null when the next prime is not below the limit", () => {
    expect(nextPrime(89n, 97n)).toBeNull();
    expect(nextPrime(89n, 98n)).toBe(97n);
  });
});
