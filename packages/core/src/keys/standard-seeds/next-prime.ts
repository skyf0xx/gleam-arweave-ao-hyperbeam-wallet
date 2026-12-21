import { bigIntFromBytes, bigIntToBytes, modPowOdd } from "./big-int";

/** Odd primes below 2^16, for the sieve. */
const SIEVE_PRIMES: readonly number[] = (() => {
  const limit = 1 << 16;
  const composite = new Uint8Array(limit);
  const primes: number[] = [];
  for (let i = 3; i < limit; i += 2) {
    if (composite[i]) continue;
    primes.push(i);
    for (let j = i * i; j < limit; j += 2 * i) composite[j] = 1;
  }
  return primes;
})();

/**
 * Odd candidates sieved per window. Primes near 2^2048 are about 710 odd
 * numbers apart, so about one search in four crosses into a second window.
 */
const WINDOW = 1024;

/**
 * Miller-Rabin rounds with random bases. A composite passes one round with
 * probability at most 1/4, so 50 rounds bound the error by 2^-100 for any
 * input. The base-2 round before them only filters out composites quickly.
 */
const RANDOM_ROUNDS = 50;

/**
 * Section 7: the smallest prime strictly greater than `start`, or of
 * `start + 1` when `start` is even. Returns null when that prime is not
 * below `limit`.
 */
export function nextPrime(start: bigint, limit: bigint): bigint | null {
  let base = (start % 2n === 0n ? start + 1n : start) + 2n;
  for (;;) {
    const sieve = sieveWindow(base);
    for (let k = 0; k < WINDOW; k++) {
      const candidate = base + 2n * BigInt(k);
      if (candidate >= limit) return null;
      if (sieve[k] === 0 && isProbablePrime(candidate)) return candidate;
    }
    base += 2n * BigInt(WINDOW);
  }
}

/** Marks with 1 each odd `base + 2k` that a sieve prime divides, except the prime itself. */
function sieveWindow(base: bigint): Uint8Array {
  const marks = new Uint8Array(WINDOW);
  for (const prime of SIEVE_PRIMES) {
    const residue = Number(base % BigInt(prime));
    // base + 2k = 0 (mod p) when k = -residue / 2 (mod p); (p + 1) / 2 is 2's inverse.
    let k = (((prime - residue) % prime) * ((prime + 1) / 2)) % prime;
    if (base + 2n * BigInt(k) === BigInt(prime)) k += prime;
    for (; k < WINDOW; k += prime) marks[k] = 1;
  }
  return marks;
}

function isProbablePrime(n: bigint): boolean {
  if (n < 5n) return n === 2n || n === 3n;
  if (n % 2n === 0n) return false;
  let d = n - 1n;
  let s = 0;
  while (d % 2n === 0n) {
    d /= 2n;
    s++;
  }
  if (!passesRound(n, d, s, 2n)) return false;
  for (let round = 0; round < RANDOM_ROUNDS; round++) {
    if (!passesRound(n, d, s, randomBase(n))) return false;
  }
  return true;
}

function passesRound(n: bigint, d: bigint, s: number, base: bigint): boolean {
  let x = modPowOdd(base, d, n);
  if (x === 1n || x === n - 1n) return true;
  for (let i = 1; i < s; i++) {
    x = (x * x) % n;
    if (x === n - 1n) return true;
  }
  return false;
}

/** Uniform enough in [2, n - 2]: 64 extra random bits make the modulo bias negligible. */
function randomBase(n: bigint): bigint {
  const bytes = crypto.getRandomValues(new Uint8Array(bigIntToBytes(n).length + 8));
  return (bigIntFromBytes(bytes) % (n - 3n)) + 2n;
}
