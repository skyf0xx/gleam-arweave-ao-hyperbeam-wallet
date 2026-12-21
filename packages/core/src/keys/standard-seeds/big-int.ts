/** Big-endian unsigned integer. */
export function bigIntFromBytes(bytes: Uint8Array): bigint {
  let hex = "0x0";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return BigInt(hex);
}

/** Little-endian unsigned integer. */
export function bigIntFromBytesLE(bytes: Uint8Array): bigint {
  return bigIntFromBytes(Uint8Array.from(bytes).reverse());
}

/** Big-endian bytes, shortest form unless `length` asks for a fixed width. */
export function bigIntToBytes(value: bigint, length?: number): Uint8Array<ArrayBuffer> {
  let hex = value.toString(16);
  if (hex.length % 2 === 1) hex = `0${hex}`;
  const width = length ?? hex.length / 2;
  if (hex.length / 2 > width) throw new Error("The integer is wider than its encoding.");
  const bytes = new Uint8Array(width);
  const offset = width - hex.length / 2;
  for (let i = 0; i < hex.length / 2; i++) bytes[offset + i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export function bigIntToBytesLE(value: bigint, length: number): Uint8Array<ArrayBuffer> {
  return bigIntToBytes(value, length).reverse();
}

export function bitLength(value: bigint): number {
  return value === 0n ? 0 : value.toString(2).length;
}

const WINDOW_BITS = 5;

/**
 * `base ** exponent mod modulus` for an odd modulus, fixed-window over
 * Montgomery products. Montgomery reduction masks and shifts in place of
 * BigInt division, which makes the prime search about twice as fast.
 */
export function modPowOdd(base: bigint, exponent: bigint, modulus: bigint): bigint {
  if (modulus % 2n === 0n) throw new Error("Montgomery reduction needs an odd modulus.");
  const shift = BigInt(bitLength(modulus));
  const r = 1n << shift;
  const mask = r - 1n;
  const negInverse = r - modInverse(modulus, r);
  const reduce = (t: bigint) => {
    const reduced = (t + (((t & mask) * negInverse) & mask) * modulus) >> shift;
    return reduced >= modulus ? reduced - modulus : reduced;
  };

  const one = r % modulus;
  const table = [one, ((base % modulus) << shift) % modulus];
  for (let i = 2; i < 1 << WINDOW_BITS; i++) table.push(reduce(table[i - 1]! * table[1]!));
  const bits = exponent.toString(2);
  let result = one;
  for (let i = 0; i < bits.length; i += WINDOW_BITS) {
    const chunk = bits.slice(i, i + WINDOW_BITS);
    for (let k = 0; k < chunk.length; k++) result = reduce(result * result);
    result = reduce(result * table[parseInt(chunk, 2)]!);
  }
  return reduce(result);
}

export function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

/** `value ** -1 mod modulus`; throws when they share a factor. */
export function modInverse(value: bigint, modulus: bigint): bigint {
  let [oldR, r] = [value % modulus, modulus];
  let [oldS, s] = [1n, 0n];
  while (r !== 0n) {
    const quotient = oldR / r;
    [oldR, r] = [r, oldR - quotient * r];
    [oldS, s] = [s, oldS - quotient * s];
  }
  if (oldR !== 1n) throw new Error("The value has no inverse for this modulus.");
  return ((oldS % modulus) + modulus) % modulus;
}
