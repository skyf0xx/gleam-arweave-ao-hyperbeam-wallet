import type { Winston } from "../models/balance";
import { userErrorMessage } from "../models/user-errors";
import { readTextCapped } from "../models/http";
import { trimTrailingSlashes } from "../models/network";

const BALANCE_TIMEOUT_MS = 10_000;
const MAX_REPLY_BYTES = 64;

/**
 * Reads the balance through the gateway's plain REST endpoint instead
 * of the arweave-js library, which converts it through a float and
 * loses precision.
 */
export async function getBalance(
  address: string,
  gatewayUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Winston> {
  const url = `${trimTrailingSlashes(gatewayUrl)}/wallet/${address}/balance`;
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(BALANCE_TIMEOUT_MS) });

  if (!response.ok) {
    throw new Error(
      userErrorMessage("arBalanceFailed", { address, gateway: gatewayUrl, status: response.status }),
    );
  }

  const body = ((await readTextCapped(response, MAX_REPLY_BYTES)) ?? "").trim();
  if (!/^\d+$/.test(body)) {
    throw new Error(
      userErrorMessage("arBalanceNotInteger", { address, body }),
    );
  }

  return body;
}
