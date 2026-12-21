import type { Winston } from "../models/balance";
import { readTextCapped } from "../models/http";
import { trimTrailingSlashes } from "../models/network";

const SUPPLY_TIMEOUT_MS = 10_000;
const MAX_REPLY_BYTES = 64;

/** Serves `/total_supply`. AR.IO gateways answer that path with an error page instead. */
const TOTAL_SUPPLY_HOST = "https://arweave.net";

/**
 * AR's total supply in winston, read from the user's gateway first,
 * then arweave.net. Throws when neither answers with a plain integer.
 */
export async function getArTotalSupply(gatewayUrl: string, fetchImpl: typeof fetch = fetch): Promise<Winston> {
  for (const host of new Set([trimTrailingSlashes(gatewayUrl), TOTAL_SUPPLY_HOST])) {
    try {
      const response = await fetchImpl(`${host}/total_supply`, { signal: AbortSignal.timeout(SUPPLY_TIMEOUT_MS) });
      const body = response.ok ? ((await readTextCapped(response, MAX_REPLY_BYTES)) ?? "").trim() : "";
      if (/^\d+$/.test(body) && BigInt(body) > 0n) return body;
    } catch {
      // Try the next host.
    }
  }
  throw new Error("No gateway answered with AR's total supply.");
}
