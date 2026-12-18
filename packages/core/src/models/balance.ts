/**
 * A Winston atomic-integer amount, always carried as a string. Never
 * converted to a floating-point number at any layer.
 */
export type Winston = string;

/** An AR balance (Winston units) for a given address. Not persisted. */
export interface Balance {
  address: string;
  winston: Winston;
}

/** An AO token balance for a given address, read via a HyperBEAM `process@1.0` read. */
/** Transfers of one token that its balance read doesn't include yet, as atomic-integer strings. */
export interface PendingAmounts {
  outgoing: string;
  incoming: string;
}

/** `token` is `null` for AR, otherwise the token's process id. */
export interface PendingTransfer extends PendingAmounts {
  token: string | null;
}

export interface TokenBalance {
  address: string;
  processId: string;
  ticker: string;
  denomination: number;
  /** The token's display name, or `null` if it couldn't be resolved (an unregistered token whose spawn tags carried no name). */
  name: string | null;
  /** Atomic integer string in the token's own smallest unit. */
  quantity: string;
  /**
   * `false` when this row couldn't be resolved with any confidence: either
   * the HyperBEAM balance read itself failed (in which case `quantity` is
   * `"0"` and `denomination` is `0`, both placeholders), or the read
   * succeeded but a non-AO process's denomination couldn't be confirmed
   * from its spawn tags (in which case `quantity` is the real atomic-unit
   * count, but `denomination` can't be trusted to scale it for display).
   * Callers must render the row as unavailable rather than formatting
   * either field. Defaults to `true` (omitted) for every balance resolved
   * with a confirmed denomination.
   */
  available?: boolean;
  /** Why `available` is `false`, in words the popup can show as-is. */
  unavailableReason?: string;
  /** Set by the popup when `quantity` has had pending sends taken off it. */
  pending?: PendingAmounts;
  /**
   * `"discovered"` for a token found from the wallet's own on-chain
   * history rather than added by hand. Such a row can be hidden, and is
   * never priced.
   */
  source?: "default" | "watched" | "discovered";
  /**
   * The token's logo on the user's gateway (`tokenLogoUrl`), or `null` when
   * it has none or it isn't a valid transaction id. Never set for a
   * discovered token: its logo, like its ticker, is the sender's claim.
   */
  logoUrl?: string | null;
  /** The spawn tags' total supply in atomic units, when they carry a positive one. */
  totalSupply?: string;
  /** The spawn tags' description: the token's own claim, like its ticker. */
  description?: string;
  /** Its ticker or name passes for a registered token's (`impersonatesRegisteredToken`). */
  lookalike?: true;
}

/**
 * `value` as an atomic-integer string: a string matching `pattern` (digits
 * only by default) or a non-negative safe integer; `null` for anything else.
 */
export function atomicString(value: unknown, pattern: RegExp = /^\d+$/): string | null {
  const text = typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? String(value) : value;
  return typeof text === "string" && pattern.test(text) ? text : null;
}
