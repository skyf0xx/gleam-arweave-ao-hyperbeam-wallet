import { z } from "zod";
import { postGraphQLWithFailover } from "../arweave/graphql";
import { blockSchema, tagSchema, transactionsReply } from "../arweave/graphql-schema";
import { ARWEAVE_ID } from "../models/arweave-id";
import { mapLimit } from "../models/concurrency";
import { withRequestTimeout } from "../models/http";
import { trimTrailingSlashes } from "../models/network";
import type { Reference, ReferenceUpdate } from "../models/reference";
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
const ID_BATCH = 50;
const CONCURRENCY = 6;
const MAX_TARGET_LENGTH = 4096;
const CONTROL_CHARACTERS = /\p{Cc}/u;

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

function readTarget(tags: ReadonlyMap<string, string>): string | undefined {
  const value = tags.get("reference-value")?.trim();
  return value !== undefined && value !== "" && value.length <= MAX_TARGET_LENGTH && !CONTROL_CHARACTERS.test(value) ? value : undefined;
}

function readTimestamp(tags: ReadonlyMap<string, string>): number {
  const value = Number(tags.get("timestamp") ?? "0");
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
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

/** Only the controller's own messages count, since anyone can tag a message with another reference's id. */
async function readUpdates(ids: string[], controller: string, gatewayUrl: string, fetchImpl: typeof fetch): Promise<Map<string, ReferenceUpdate[]>> {
  const wanted = new Set(ids);
  const updates = new Map<string, ReferenceUpdate[]>();
  for (let i = 0; i < ids.length; i += ID_BATCH) {
    const batch = ids.slice(i, i + ID_BATCH);
    const messages = await scan({ owners: [controller], tags: [{ name: "reference-id", values: batch }] }, gatewayUrl, fetchImpl);
    for (const message of messages) {
      const referenceId = message.tags.get("reference-id") ?? "";
      const target = readTarget(message.tags);
      if (!wanted.has(referenceId) || message.owner !== controller || target === undefined) continue;
      const list = updates.get(referenceId) ?? [];
      list.push({ id: message.id, target, timestamp: readTimestamp(message.tags), ...(message.height ? { blockHeight: message.height } : {}) });
      updates.set(referenceId, list);
    }
  }
  return updates;
}

/**
 * Finds the references an address controls, with each one's updates and
 * offset name. A reference's current target is the newest of its own
 * value and its updates'; an update replaces it only when its
 * timestamp is higher. Needs one gateway to answer the scans. An offset
 * name that can't be read is left off.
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
  const ids = [...found.keys()];
  const updates = await readUpdates(ids, address, gatewayUrl, fetchImpl);

  const references = await mapLimit([...found.values()], CONCURRENCY, async (message): Promise<Reference> => {
    const history = (updates.get(message.id) ?? []).sort(
      (a, b) => b.timestamp - a.timestamp || (b.blockHeight ?? Number.MAX_SAFE_INTEGER) - (a.blockHeight ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id),
    );
    let target = readTarget(message.tags);
    let stamp = readTimestamp(message.tags);
    for (const update of history) {
      if (update.timestamp > stamp) {
        target = update.target;
        stamp = update.timestamp;
      }
    }
    const offsetName = await readOffsetName(message.id, gatewayUrl, fetchImpl);
    return {
      id: message.id,
      ...(target === undefined ? {} : { target }),
      ...(offsetName === undefined ? {} : { offsetName }),
      ...(message.height ? { blockHeight: message.height } : {}),
      updates: history,
    };
  });
  return references.sort((a, b) => (b.blockHeight ?? Number.MAX_SAFE_INTEGER) - (a.blockHeight ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id));
}
