export const CURVE_KNEE_ATOMIC = 100n * 10n ** 12n;

export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new Error("isqrt of a negative number.");
  if (n < 2n) return n;
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) {
    const next = (x + n / x) >> 1n;
    if (next >= x) return x;
    x = next;
  }
}

/**
 * Daily points for a combined AR and AO balance (POINTS.md § Rules →
 * Whale curve). Below the knee it's linear. Above it, the curve bends
 * so points grow slower, matching the line's slope right at the knee.
 */
export function curve(atomic: bigint): bigint {
  if (atomic <= CURVE_KNEE_ATOMIC) return atomic;
  return 2n * isqrt(CURVE_KNEE_ATOMIC * atomic) - CURVE_KNEE_ATOMIC;
}
