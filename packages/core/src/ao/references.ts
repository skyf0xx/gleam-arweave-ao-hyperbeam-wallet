import { z } from "zod";
import { postGraphQLWithFailover } from "../arweave/graphql";
import { blockSchema, tagSchema, transactionsReply } from "../arweave/graphql-schema";
import { ARWEAVE_ID } from "../models/arweave-id";
import { mapLimit } from "../models/concurrency";
import { withRequestTimeout } from "../models/http";
import { trimTrailingSlashes } from "../models/network";
import type { Reference } from "../models/reference";
import { userErrorMessage } from "../models/user-errors";
import { readByteRange, shortestOffsetLabel } from "./reference-offset";

export interface DiscoverReferencesOptions {
  address: string;
  gatewayUrl: string;
  fetchImpl?: typeof fetch;
}

/** The host that serves a message at its byte offset, such as `392181333m.arweave.net`. */
const OFFSET_HOST = "arweave.net";
const DEVICE = "reference@1.0";
const PAGE_SIZE = 100;
const MAX_PAGES = 5;
const CONCURRENCY = 6;

const QUERY = `query ($first: Int!, $after: String, $owners: [String!], $tags: [TagFilter!]!) {
  transactions(first: $first, after: $after, sort: HEIGHT_DESC, owners: $owners, tags: $tags) {
    pageInfo { hasNextPage }
    edges { cursor node { id owner { address } block { height } tags { name value } } }
  }
}`;

const nodeSchema = z.object({
  id: z.string(),
  owner: z.object({ address: z.string() }),
  block: blockSchema({ height: z.number() }),
  tags: z.array(tagSchema),
});

const replySchema = transactionsReply(nodeSchema);

interface Message {
  id: string;
  owner: string;
  height?: number;
  tags: ReadonlyMap<string, string>;
}

// A message that repeats a tag name is ambiguous, so it is skipped.
function toMessage(node: z.output<typeof nodeSchema>): Message | null {
  if (!ARWEAVE_ID.test(node.id)) return null;
  const tags = new Map<string, string>();
  for (const { name, value } of node.tags) {
    if (tags.has(name)) return null;
    tags.set(name, value);
  }
  const height = node.block?.height;
  return { id: node.id, owner: node.owner.address, ...(height !== undefined && height > 0 ? { height } : {}), tags };
}

/** A reference is controlled by its `authority` tag, or by its owner when it has none. Updates carry `reference-id` and aren't references. */
function controlledReference(message: Message, address: string): Message | null {
  const { tags } = message;
  if (tags.get("device") !== DEVICE || tags.has("reference-id")) return null;
  return (tags.get("authority") ?? message.owner) === address ? message : null;
}

type Filter = { owners?: string[]; tags: Array<{ name: string; values: string[] }> };

/** Throws when no gateway answers, so an outage isn't shown as "no references". */
async function scan(filter: Filter, gatewayUrl: string, fetchImpl: typeof fetch): Promise<Message[]> {
  const messages: Message[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const reply = await postGraphQLWithFailover(
      gatewayUrl,
      QUERY,
      { first: PAGE_SIZE, after, owners: filter.owners, tags: filter.tags },
      replySchema,
      fetchImpl,
      (gateway, detail) => userErrorMessage("collectibleLookupFailed", { gateway, detail }),
    );
    const connection = reply.data?.transactions;
    const edges = connection?.edges ?? [];
    for (const { node } of edges) {
      const message = toMessage(node);
      if (message) messages.push(message);
    }
    if (!connection?.pageInfo?.hasNextPage || edges.length === 0) break;
    after = edges[edges.length - 1]?.cursor;
  }
  return messages;
}

async function readOffsetName(id: string, gatewayUrl: string, fetchImpl: typeof fetch): Promise<string | undefined> {
  try {
    const response = await fetchImpl(`${trimTrailingSlashes(gatewayUrl)}/raw/${id}`, { method: "HEAD" });
    if (!response.ok) return undefined;
    const range = readByteRange(response.headers);
    const label = range ? shortestOffsetLabel(range) : undefined;
    return label === undefined ? undefined : `${label}.${OFFSET_HOST}`;
  } catch {
    return undefined;
  }
}

/**
 * Finds the references an address controls, with each one's offset
 * name. Needs one gateway to answer the scans. An offset name that
 * can't be read is left off.
 */
export async function discoverReferences(options: DiscoverReferencesOptions): Promise<Reference[]> {
  const { address, gatewayUrl } = options;
  const fetchImpl = withRequestTimeout(options.fetchImpl ?? fetch);
  const device = { name: "device", values: [DEVICE] };
  const [byAuthority, byOwner] = await Promise.all([
    scan({ tags: [device, { name: "authority", values: [address] }] }, gatewayUrl, fetchImpl),
    scan({ owners: [address], tags: [device] }, gatewayUrl, fetchImpl),
  ]);

  const found = new Map<string, Message>();
  for (const message of [...byAuthority, ...byOwner]) {
    const reference = controlledReference(message, address);
    if (reference && !found.has(reference.id)) found.set(reference.id, reference);
  }
  const references = await mapLimit([...found.values()], CONCURRENCY, async (message): Promise<Reference> => {
    const offsetName = await readOffsetName(message.id, gatewayUrl, fetchImpl);
    return {
      id: message.id,
      ...(offsetName === undefined ? {} : { offsetName }),
      ...(message.height ? { blockHeight: message.height } : {}),
    };
  });
  return references.sort((a, b) => (b.blockHeight ?? Number.MAX_SAFE_INTEGER) - (a.blockHeight ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id));
}
