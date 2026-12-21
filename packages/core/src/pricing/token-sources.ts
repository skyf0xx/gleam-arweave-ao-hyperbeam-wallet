import { queryTokenMetadata } from "../arweave/token-metadata";
import type { TokenMetadata } from "../models/token-metadata";

/**
 * The single source of truth for every token this wallet knows how to
 * identify and price. One entry per token. `processId` is null for AR,
 * since it isn't an AO process, and set for every AO token.
 * `packages/ui` imports this registry rather than redefining the AO
 * process id, so it exists in exactly one place.
 *
 * `priceSource` is null for any token with no confirmed listing on a
 * price provider. There's no reliable way to find a price-provider id
 * for an arbitrary AO process at runtime. An unmapped token's price
 * stays "unavailable" rather than guessed.
 */
export type CoinGeckoId = "arweave" | "ao-computer" | (string & {});

export type CoinPaprikaId = "ar-arweave" | (string & {});

export interface TokenPriceSource {
  coinGeckoId: CoinGeckoId;
  coinPaprikaId: CoinPaprikaId;
}

export interface RegisteredToken {
  ticker: string;
  name: string;
  /** Null for AR. Otherwise the token's AO process id. */
  processId: string | null;
  priceSource: TokenPriceSource | null;
}

export const DEFAULT_TOKEN_REGISTRY: readonly RegisteredToken[] = [
  {
    ticker: "AR",
    name: "Arweave",
    processId: null,
    priceSource: { coinGeckoId: "arweave", coinPaprikaId: "ar-arweave" },
  },
  {
    ticker: "AO",
    name: "AO",
    processId: "0syT13r0s0tgPmIed95bJnuSqaD29HQNN8D3ElLSrsc",
    priceSource: { coinGeckoId: "ao-computer", coinPaprikaId: "ao-ao-computer" },
  },
];

export const AR_TOKEN = DEFAULT_TOKEN_REGISTRY[0] as RegisteredToken;
export const AO_TOKEN = DEFAULT_TOKEN_REGISTRY[1] as RegisteredToken;

export function priceSourceForProcessId(processId: string): TokenPriceSource | null {
  return DEFAULT_TOKEN_REGISTRY.find((token) => token.processId === processId)?.priceSource ?? null;
}

export function isRegisteredProcessId(processId: string): boolean {
  return DEFAULT_TOKEN_REGISTRY.some((token) => token.processId === processId);
}

/**
 * Identifies an AO token not in the registry, by reading its spawn
 * tags from the gateway. It's a fallback for unknown tokens, with no
 * extra network round-trip of its own.
 *
 * A registered process id is never looked up this way: callers should
 * check the registry first. On any lookup failure this returns null
 * instead of throwing. A caller that needs to tell "no metadata" apart
 * from "gateway error" should call `queryTokenMetadata` directly instead.
 */
export async function resolveUnregisteredTokenMetadata(
  processId: string,
  gatewayUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenMetadata | null> {
  try {
    return await queryTokenMetadata(processId, gatewayUrl, fetchImpl);
  } catch {
    return null;
  }
}

/**
 * Current spot price of one registered token, in the currency the
 * request named. Keyed like the token registry, with a null process id
 * for AR. A null price means it couldn't be computed: both providers,
 * or the exchange rate, were unavailable. It's never a fake 0.
 */
export interface TokenPrice {
  processId: string | null;
  price: number | null;
  /** Fractional price move over 24 hours, in the same currency. Null when unknown, or when the token is the currency itself. */
  change24h: number | null;
}
