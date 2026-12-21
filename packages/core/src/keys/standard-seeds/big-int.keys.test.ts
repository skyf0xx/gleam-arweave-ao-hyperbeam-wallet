import { describe, expect, it } from "vitest";
import { bigIntFromBytes, bigIntFromBytesLE, bigIntToBytes, bigIntToBytesLE, modInverse, modPowOdd } from "./big-int";

function slowModPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  for (let b = base % modulus, e = exponent; e > 0n; e >>= 1n, b = (b * b) % modulus) {
    if (e & 1n) result = (result * b) % modulus;
  }
  return result;
}

const random = (bytes: number) => bigIntFromBytes(crypto.getRandomValues(new Uint8Array(bytes)));

describe("big-int", () => {
  it("round-trips big- and little-endian bytes", () => {
    expect(bigIntFromBytes(Uint8Array.of(1, 2))).toBe(0x0102n);
    expect(bigIntFromBytesLE(Uint8Array.of(1, 2))).toBe(0x0201n);
    expect(bigIntToBytes(0x0102n)).toEqual(Uint8Array.of(1, 2));
    expect(bigIntToBytes(0x0102n, 4)).toEqual(Uint8Array.of(0, 0, 1, 2));
    expect(bigIntToBytesLE(0x0102n, 4)).toEqual(Uint8Array.of(2, 1, 0, 0));
    expect(() => bigIntToBytes(0x010203n, 2)).toThrow();
  });

  it("matches square-and-multiply for odd moduli", () => {
    for (const bytes of [1, 8, 64, 256]) {
      const modulus = random(bytes) | 1n | 2n;
      const base = random(bytes + 3);
      const exponent = random(bytes);
      expect(modPowOdd(base, exponent, modulus)).toBe(slowModPow(base, exponent, modulus));
    }
    expect(modPowOdd(5n, 0n, 7n)).toBe(1n);
    expect(() => modPowOdd(5n, 3n, 8n)).toThrow();
  });

  it("inverts and refuses a shared factor", () => {
    expect((modInverse(65537n, 1000n * 1009n) * 65537n) % (1000n * 1009n)).toBe(1n);
    expect(() => modInverse(6n, 9n)).toThrow();
  });
});
