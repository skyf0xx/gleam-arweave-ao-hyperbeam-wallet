import { atomicString, type TokenBalance } from "../models/balance";
import { L1_TOKEN_NODE_URLS, trimTrailingSlashes } from "../models/network";
import type { TokenTransport } from "../models/token-metadata";
import { readLegacyTokenBalance } from "./legacy-token";
import { AO_LEGACY_CU_URL } from "./result";
import { userErrorMessage } from "../models/user-errors";
import { readCappedDigits, readCappedText } from "./capped-body";
import { z } from "zod";
import { errorMessage } from "../models/error-message";

const COMPUTE_TIMEOUT_MS = 8_000;

/**
 * Reads a legacy AO token balance through HyperBEAM's compute path:
 * `GET /{processId}~process@1.0/compute/balances/{address}`.
 *
 * HyperBEAM answers 404 for an address the token has never credited.
 * That covers every fresh wallet, and counts as a balance of 0. A
 * process that doesn't exist answers 500 and still fails.
 */
export async function getTokenBalance(
  processId: string,
  address: string,
  peerUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenBalance> {
  return (await queryBalance(processId, address, peerUrl, fetchImpl)) ?? parseBalanceResponse("0", processId, address);
}

const BALANCE_RESPONSE_MAX_BYTES = 64 * 1024;
const NUMBER_RESPONSE_MAX_BYTES = 4096;

async function queryBalance(
  processId: string,
  address: string,
  peerUrl: string,
  fetchImpl: typeof fetch,
): Promise<TokenBalance | null> {
  const url = `${trimTrailingSlashes(peerUrl)}/${processId}~process@1.0/compute/balances/${address}`;
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(COMPUTE_TIMEOUT_MS) });

  if (response.status === 404) return null;

  if (!response.ok) {
    throw new Error(
      userErrorMessage("aoBalanceFailed", { address, process: processId, peer: peerUrl, status: response.status }),
    );
  }

  const text = await readCappedText(response, BALANCE_RESPONSE_MAX_BYTES);
  return parseBalanceResponse(text === null ? null : JSON.parse(text), processId, address);
}

/**
 * A live HyperBEAM node's balance response can be a bare quantity with
 * no denomination, and there's no separate way to look that up. In
 * practice that bare shape only ever comes from the AO token, so it
 * defaults to AO's own denomination instead of 0. Defaulting to 0 would
 * show every balance as a whole, undivided number.
 */
export const AO_TOKEN_DENOMINATION = 12;

const balanceObjectSchema = z.object({
  balance: z.unknown().optional(),
  quantity: z.unknown().optional(),
  ticker: z.string().optional().catch(undefined),
  denomination: z.number().optional().catch(undefined),
  name: z.string().optional().catch(undefined),
});

function parseBalanceResponse(
  body: unknown,
  processId: string,
  address: string,
): TokenBalance {
  const bare = atomicString(body);
  if (bare !== null) {
    return {
      address,
      processId,
      ticker: processId,
      denomination: AO_TOKEN_DENOMINATION,
      name: null,
      quantity: bare,
    };
  }

  const candidate = balanceObjectSchema.safeParse(body);
  if (candidate.success) {
    const quantity = atomicString(candidate.data.balance ?? candidate.data.quantity);

    if (quantity !== null) {
      return {
        address,
        processId,
        ticker: candidate.data.ticker ?? processId,
        denomination: candidate.data.denomination ?? AO_TOKEN_DENOMINATION,
        name: candidate.data.name ?? null,
        quantity,
      };
    }
  }

  throw new Error(
    `Unrecognized AO balance response shape for process "${processId}", address "${address}": ${JSON.stringify(body)}`,
  );
}

export interface ReadTokenBalanceOptions {
  processId: string;
  address: string;
  transport: TokenTransport;
  gatewayUrl: string;
  peerUrl: string | null;
  cuUrl?: string;
  fetchImpl?: typeof fetch;
  label?: string;
  l1NodeUrls?: readonly string[];
}

/**
 * Reads an address's atomic balance on a process, wherever that kind of
 * token actually lives: the L1 path for an L1 token, else the peer's
 * compute path, then a legacy dry-run as a last resort. If none of them
 * answer, the error names every source tried.
 */
export async function readTokenBalance(options: ReadTokenBalanceOptions): Promise<string> {
  const { processId, address, transport, gatewayUrl, peerUrl, label } = options;
  const fetchImpl = options.fetchImpl ?? fetch;
  if (transport === "l1") return readL1Balance(processId, address, gatewayUrl, peerUrl, fetchImpl, label, options.l1NodeUrls);
  const failures: string[] = [];
  if (peerUrl !== null) {
    try {
      return (await getTokenBalance(processId, address, trimTrailingSlashes(peerUrl), fetchImpl)).quantity;
    } catch (error) {
      failures.push(`${hostOf(peerUrl)} (${shortReason(error)})`);
    }
  }
  const cuUrl = options.cuUrl ?? AO_LEGACY_CU_URL;
  try {
    return await readLegacyTokenBalance(processId, address, cuUrl, fetchImpl);
  } catch (error) {
    failures.push(`${hostOf(cuUrl)} (${shortReason(error)})`);
  }
  throw balanceReadError(label, failures);
}

/**
 * The balance of an L1-scheduled process, from its `now/as/balance`
 * path. These processes keep balances in a different structure, so the
 * usual compute path answers 404 even for real holders. This path
 * answers 0 for an address the token never credited, so a 404 here
 * means no node could answer at all, and this throws instead of
 * showing a false 0.
 *
 * It asks the gateway, the known L1 nodes and the peer together,
 * grouped by how far each has caught up for this process, and races
 * each group. A node that hasn't caught up on a transfer yet can still
 * answer 200 with a stale balance.
 *
 * The answer is read as text, not JSON: a JSON number can lose
 * precision on a large balance, and a gateway can answer 200 with an
 * HTML page instead of a number.
 */
export async function readL1Balance(
  processId: string,
  address: string,
  gatewayUrl: string,
  peerUrl: string | null,
  fetchImpl: typeof fetch = fetch,
  label?: string,
  l1NodeUrls: readonly string[] = L1_TOKEN_NODE_URLS,
): Promise<string> {
  const groups = await furthestAheadFirst(
    processId,
    [...new Set([gatewayUrl, ...l1NodeUrls, peerUrl].filter((url): url is string => url !== null).map(trimTrailingSlashes))],
    fetchImpl,
  );
  const failures: string[] = [];
  for (const hosts of groups) {
    const answer = await firstL1Answer(processId, address, hosts, fetchImpl);
    if ("quantity" in answer) return answer.quantity;
    failures.push(...answer.failures);
  }
  throw balanceReadError(label, failures);
}

async function firstL1Answer(
  processId: string,
  address: string,
  hosts: string[],
  fetchImpl: typeof fetch,
): Promise<{ quantity: string } | { failures: string[] }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException("timed out", "TimeoutError")), COMPUTE_TIMEOUT_MS);
  const failures: string[] = [];
  const ask = async (host: string, index: number): Promise<string> => {
    let failure: string;
    try {
      const url = `${host}/${processId}~process@1.0/now/as/balance?as=execution&balance=${address}`;
      const response = await fetchImpl(url, { signal: controller.signal });
      const quantity = response.ok ? await readCappedDigits(response, NUMBER_RESPONSE_MAX_BYTES) : null;
      if (quantity !== null) return quantity;
      failure = response.ok ? "unreadable answer" : `HTTP ${response.status}`;
    } catch (error) {
      failure = shortReason(error);
    }
    failures[index] = `${hostOf(host)} (${failure})`;
    throw new Error(failures[index]);
  };
  try {
    return { quantity: await Promise.any(hosts.map(ask)) };
  } catch {
    return { failures };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

const SLOT_TIMEOUT_MS = 1_500;

/**
 * Groups hosts by how far each has processed this process, furthest
 * first. A host that doesn't answer in time gets its own group at the
 * end, since its progress is unknown and it should never race one that did.
 */
async function furthestAheadFirst(processId: string, hosts: string[], fetchImpl: typeof fetch): Promise<string[][]> {
  const slots = await Promise.all(
    hosts.map(async (host) => {
      try {
        const response = await fetchImpl(`${host}/${processId}~process@1.0/slot/current`, { signal: AbortSignal.timeout(SLOT_TIMEOUT_MS) });
        const slot = response.ok ? await readCappedDigits(response, NUMBER_RESPONSE_MAX_BYTES) : null;
        return slot !== null ? BigInt(slot) : -1n;
      } catch {
        return -1n;
      }
    }),
  );
  const known = [...new Set(slots.filter((slot) => slot >= 0n))].sort((a, b) => (a > b ? -1 : 1));
  return [
    ...known.map((slot) => hosts.filter((_, index) => slots[index] === slot)),
    ...hosts.filter((_, index) => slots[index]! < 0n).map((host) => [host]),
  ];
}

function balanceReadError(label: string | undefined, failures: string[]): Error {
  return new Error(
    userErrorMessage("tokenBalanceUnreadable", { label: label ?? "token", failures: failures.join(", ") }),
  );
}

function shortReason(error: unknown): string {
  const message = errorMessage(error);
  const status = /HTTP (\d{3})|answered (\d{3})/.exec(message);
  if (status) return `HTTP ${status[1] ?? status[2]}`;
  if (/timed? ?out|abort/i.test(message)) return "timed out";
  return "unreadable answer";
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
