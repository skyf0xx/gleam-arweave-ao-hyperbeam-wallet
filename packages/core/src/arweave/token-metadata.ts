import { classifyAsset } from "../ao/asset-scan";
import type { TokenMetadata, TokenTransport } from "../models/token-metadata";
import { FALLBACK_GATEWAY_URLS } from "./first-run-gateway";
import { isArweaveId } from "../models/arweave-id";
import { z } from "zod";
import { tagValue, type Tag } from "../models/tag";
import { trimTrailingSlashes } from "../models/network";
import { postGraphQL } from "./graphql";
import { tagSchema, transactionsReply } from "./graphql-schema";

/** A process id is the id of the transaction that spawned it, so this queries by id. */
const transactionsByIdSchema = transactionsReply(z.object({ id: z.string(), tags: z.array(tagSchema) }));

/**
 * Where to load a token's logo from. The logo tag must be an Arweave
 * transaction id, served through the user's own https gateway.
 * Anything else, like a URL or a data URI, is an attempt to point the
 * popup somewhere else, and returns null.
 */
export function tokenLogoUrl(gatewayUrl: string, logo: string | null): string | null {
  if (logo === null || !isArweaveId(logo)) return null;
  try {
    const gateway = new URL(gatewayUrl);
    return gateway.protocol === "https:" ? `${gateway.origin}/${logo}` : null;
  } catch {
    return null;
  }
}

/**
 * Token metadata read directly from an AO process's spawn tags through
 * the gateway's GraphQL endpoint. No dry run or compute round trip
 * needed. Spawn tags never change once a process exists, so a resolved
 * result can be cached forever.
 *
 * Tag names are matched case-insensitively: live gateways return them
 * lowercased, not in the title case the spec examples show. A field
 * the spawn tags didn't carry comes back null, never a made-up
 * default. Throws if the gateway request fails or no transaction with
 * that id exists.
 */
export async function queryTokenMetadata(
  processId: string,
  gatewayUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenMetadata> {
  const query = `
    query ($ids: [ID!]!) {
      transactions(ids: $ids) {
        edges {
          node {
            id
            tags { name value }
          }
        }
      }
    }
  `;

  const body = await postGraphQL(
    trimTrailingSlashes(gatewayUrl),
    query,
    { ids: [processId] },
    transactionsByIdSchema,
    fetchImpl,
    (_gateway, detail, kind) =>
      kind === "http"
        ? `Gateway GraphQL metadata query for process "${processId}" failed (${detail}).`
        : `Gateway GraphQL metadata query for process "${processId}" returned errors: ${detail}`,
  );

  const edge = body.data?.transactions?.edges.find((candidate) => candidate.node.id === processId);

  if (!edge) {
    throw new Error(
      `No spawn transaction found for process "${processId}" — cannot resolve token metadata.`,
    );
  }

  return tokenMetadataFromTags(processId, edge.node.tags);
}

/** The gateways a token's decimals are checked against: two besides the main one. */
export function crossCheckGatewayUrls(gatewayUrl: string): string[] {
  // A trailing dot names the same host, so "arweave.net." must not count
  // as a different gateway to check against.
  const host = (url: string) => {
    try {
      const parsed = new URL(url);
      let name = parsed.hostname;
      while (name.endsWith(".")) name = name.slice(0, -1);
      return `${name}:${parsed.port}`;
    } catch {
      return url;
    }
  };
  return ["https://arweave.net", ...FALLBACK_GATEWAY_URLS].filter((url) => host(url) !== host(gatewayUrl)).slice(0, 2);
}

/**
 * `agreed` means at least one other gateway answered and every one
 * that did gave the same decimals, transport, asset class, ticker and
 * name. `disagreed` means one gave a different answer; the decimals
 * then come back null and the amount shows unscaled. `unconfirmed` means no other gateway answered at
 * all, so the decimals also come back null. Trusting one gateway's
 * word alone is exactly what this check exists to refuse.
 */
export type TokenMetadataCheck = "agreed" | "disagreed" | "unconfirmed";

/** What a review reads a token as. Each comes from the spawn tags, so honest gateways all give the same. */
function sameIdentity(a: TokenMetadata, b: TokenMetadata): boolean {
  return (
    a.denomination === b.denomination &&
    a.transport === b.transport &&
    a.assetClass === b.assetClass &&
    a.ticker === b.ticker &&
    a.name === b.name
  );
}

/**
 * Queries token metadata from the main gateway, checked against other
 * gateways in parallel. One gateway alone could report 12 decimals for
 * a 6-decimal token and make an amount read a million times too small,
 * or call a collectible a fungible token. A gateway that fails to
 * answer gets no vote. Throws under the same conditions as the plain
 * metadata query.
 */
export async function queryCheckedTokenMetadata(
  processId: string,
  gatewayUrl: string,
  checkUrls: readonly string[],
  fetchImpl: typeof fetch = fetch,
): Promise<{ metadata: TokenMetadata; check: TokenMetadataCheck }> {
  const [metadata, others] = await Promise.all([
    queryTokenMetadata(processId, gatewayUrl, fetchImpl),
    Promise.allSettled(checkUrls.map((url) => queryTokenMetadata(processId, url, fetchImpl))),
  ]);
  const answers = others.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  if (answers.some((other) => !sameIdentity(other, metadata))) {
    return { metadata: { ...metadata, denomination: null }, check: "disagreed" };
  }
  if (answers.length === 0) return { metadata: { ...metadata, denomination: null }, check: "unconfirmed" };
  return { metadata, check: "agreed" };
}

/** Only the L1 scheduler takes messages as plain L1 transactions. */
export function transportFromTags(tags: Tag[]): TokenTransport {
  const scheduler = tagValue(tags, "scheduler-device", { anyCase: true });
  return scheduler === "arweave-scheduler@1.0" ? "l1" : "mu";
}

export function tokenMetadataFromTags(processId: string, tags: Tag[]): TokenMetadata {
  const read = (name: string): string | null => tagValue(tags, name, { anyCase: true }) ?? null;

  const rawDenomination = read("denomination");
  // Capped at two digits. Anyone can tag a token, and a huge exponent would throw while rendering.
  const denomination =
    rawDenomination !== null && /^\d{1,2}$/.test(rawDenomination) ? Number(rawDenomination) : null;

  return {
    processId,
    transport: transportFromTags(tags),
    assetClass: classifyAsset(tags),
    denomination,
    ticker: read("ticker"),
    name: read("name"),
    description: read("description"),
    logo: read("logo"),
    totalSupply: read("total-supply"),
  };
}
