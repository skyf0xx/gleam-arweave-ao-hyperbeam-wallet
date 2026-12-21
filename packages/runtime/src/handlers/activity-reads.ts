import { getTransferOutcome, readTokenSwapHeight } from "@gleam/core/src/ao/index.ts";
import { COLLECTIBLE_TRANSFER_QUANTITY } from "@gleam/core/src/ao/collectible-transfer.ts";
import { queryActivityTransactions, queryBlockHeights, queryAoTransferActivity, queryL1TokenReceipts } from "@gleam/core/src/arweave/graphql.ts";
import { mergeActivity } from "@gleam/core/src/activity/index.ts";
import type {
  ActivityEntry,
  ActivityPage,
  CollectibleRef,
  NetworkSettings,
  PendingTransfer,
  StoragePort,
  TimerPort,
  TokenTransport,
} from "@gleam/core";
import { activityLogKey, loadActivityLog, loadWallets, parseActivityLog } from "../stored-data";
import { readL1NodeUrls } from "../peers";
import { updateStored } from "../storage-update";
import { COLLECTIBLES_KEY_PREFIX, isCollectiblesCache, type CollectiblesReads } from "./collectibles-reads";
import {
  DISCOVERED_TOKENS_KEY_PREFIX,
  TOKEN_METADATA_KEY_PREFIX,
  isDiscoveredTokensCache,
  isValidTokenMetadata,
  loadHiddenProcessIds,
  loadWatchedProcessIds,
  readBalance,
  tryTokenMetadata,
} from "./token-reads";

// A transaction's anchor block expires after about 100 minutes. Past that,
// an unmined transaction can never land.
const NEVER_MINED_MS = 2 * 60 * 60 * 1000;
const NEVER_MINED_ERROR = "This send never reached a block, so nothing moved.";
const MAX_COLLECTIBLE_RECEIPTS = 10;
const ACTIVITY_PAGE_LIMIT = 50;

function settle<T>(promise: Promise<T>): Promise<{ ok: true; entries: T } | { ok: false; error: unknown }> {
  return promise.then(
    (entries) => ({ ok: true as const, entries }),
    (error: unknown) => ({ ok: false as const, error }),
  );
}

export class ActivityReads {
  constructor(
    private readonly storage: StoragePort,
    private readonly loadSettings: () => Promise<NetworkSettings>,
    private readonly collectibles: CollectiblesReads,
  ) {}

  async getActivity(req: { address: string; cursor?: string }): Promise<ActivityPage> {
    void req.cursor; // not implemented: only the most recent entries are returned.
    const settings = await this.loadSettings();
    const [localLog, arResult, aoResult, l1Receipts] = await Promise.all([
      loadActivityLog(this.storage, req.address),
      settle(queryActivityTransactions(req.address, settings.gatewayUrl, ACTIVITY_PAGE_LIMIT)),
      settle(queryAoTransferActivity(req.address, settings.gatewayUrl, ACTIVITY_PAGE_LIMIT)),
      queryL1TokenReceipts(req.address, settings.gatewayUrl, ACTIVITY_PAGE_LIMIT).catch(() => []),
    ]);
    // Throws only when both the AR and AO queries fail, leaving nothing to merge with the local log.
    if (!arResult.ok && !aoResult.ok) throw arResult.error;
    const arEntries = arResult.ok ? arResult.entries : [];
    const aoEntries = aoResult.ok ? aoResult.entries : [];
    const [receipts, collectibleReceipts] = await Promise.all([
      this.receiptsForListedTokens(req.address, l1Receipts, settings),
      this.heldCollectibleReceipts(req.address, l1Receipts, settings),
    ]);
    const gatewayEntries = [
      ...(await this.resolveSingleUnitTransfers([...arEntries, ...aoEntries], settings)),
      ...receipts,
      ...collectibleReceipts,
    ];

    return mergeActivity(localLog, gatewayEntries, ACTIVITY_PAGE_LIMIT);
  }

  /**
   * An L1 receipt is anyone's claim. It's kept only for a token the user
   * already lists, watched or discovered and not hidden, whose spawn tags
   * mark it fungible. Reads only cached discovery, never starts one.
   */
  private async receiptsForListedTokens(
    address: string,
    receipts: ActivityEntry[],
    settings: NetworkSettings,
  ): Promise<ActivityEntry[]> {
    if (receipts.length === 0) return [];
    const [watched, hidden, rawDiscovered] = await Promise.all([
      loadWatchedProcessIds(this.storage, address),
      loadHiddenProcessIds(this.storage, address),
      this.storage.get<unknown>(`${DISCOVERED_TOKENS_KEY_PREFIX}${address}`),
    ]);
    const discovered = isDiscoveredTokensCache(rawDiscovered) ? rawDiscovered.processIds : [];
    const listed = new Set([...watched, ...discovered].filter((id) => !hidden.includes(id)));
    const tokens = [...new Set(receipts.flatMap((entry) => (entry.token && listed.has(entry.token) ? [entry.token] : [])))];
    const fungible = new Set<string>();
    await Promise.all(
      tokens.map(async (id) => {
        const metadata = await tryTokenMetadata(this.storage, id, settings);
        if (metadata?.transport === "l1" && metadata.assetClass === "fungible") fungible.add(id);
      }),
    );
    return receipts.filter((entry) => entry.token && fungible.has(entry.token));
  }

  /**
   * A receipt is anyone's claim. It counts only for an asset whose spawn
   * tags mark it unique and whose balance this wallet holds, checked
   * against the cached collectibles or else a balance read. Looks at the
   * newest receipt of each asset, up to `MAX_COLLECTIBLE_RECEIPTS` of them.
   */
  private async heldCollectibleReceipts(
    address: string,
    receipts: ActivityEntry[],
    settings: NetworkSettings,
  ): Promise<ActivityEntry[]> {
    const newest = new Map<string, ActivityEntry>();
    for (const entry of receipts) {
      if (entry.token && entry.amount === COLLECTIBLE_TRANSFER_QUANTITY && !newest.has(entry.token)) newest.set(entry.token, entry);
    }
    if (newest.size === 0) return [];
    const raw = await this.storage.get<unknown>(`${COLLECTIBLES_KEY_PREFIX}${address}`);
    const cached = new Map((isCollectiblesCache(raw) ? raw.collectibles : []).map((collectible) => [collectible.id, collectible]));
    const held = await Promise.all(
      [...newest.values()].slice(0, MAX_COLLECTIBLE_RECEIPTS).map(async (entry): Promise<ActivityEntry | null> => {
        const id = entry.token!;
        const metadata = await tryTokenMetadata(this.storage, id, settings);
        if (metadata?.transport !== "l1" || metadata.assetClass !== "unique") return null;
        const known = cached.get(id);
        if (!known) {
          const quantity = await readBalance(this.storage, settings, { processId: id, address, transport: "l1" }).catch(() => "0");
          if (BigInt(quantity) === 0n) return null;
        }
        const collectible: CollectibleRef = known
          ? { id, name: known.name, ...(known.imageUrl ? { imageUrl: known.imageUrl } : {}) }
          : { id, ...(metadata.name ? { name: metadata.name } : {}) };
        return {
          txId: entry.txId,
          type: "receive",
          status: entry.status,
          address: entry.address,
          amount: null,
          tags: entry.tags,
          timestamp: entry.timestamp,
          collectible,
          // Holding the asset doesn't confirm this receipt's sender moved it.
          ...(entry.unverified ? { unverified: true as const } : {}),
        };
      }),
    );
    const received = held.filter((entry): entry is ActivityEntry => entry !== null);
    if (received.some((entry) => !cached.has(entry.collectible!.id))) await this.collectibles.markStale(address);
    return received;
  }

  /** The gateway parser reads an L1 transfer of exactly 1 unit as a collectible send. Fungible spawn tags override that. */
  private async resolveSingleUnitTransfers(entries: ActivityEntry[], settings: NetworkSettings): Promise<ActivityEntry[]> {
    const ids = [...new Set(entries.flatMap((entry) => (entry.collectible && !entry.token ? [entry.collectible.id] : [])))];
    if (ids.length === 0) return entries;
    const fungible = new Set<string>();
    await Promise.all(
      ids.map(async (id) => {
        const metadata = await tryTokenMetadata(this.storage, id, settings);
        if (metadata?.assetClass === "fungible") fungible.add(id);
      }),
    );
    return entries.map((entry) => {
      if (!entry.collectible || !fungible.has(entry.collectible.id)) return entry;
      const { collectible, ...rest } = entry;
      return { ...rest, token: collectible.id, amount: "1" };
    });
  }

  /**
   * Re-runs `getActivity` for an address with a locally-pending entry and
   * saves the result. This writes back an entry the gateway has since
   * indexed as confirmed, even with no popup open to trigger a read.
   * Only entries `mergeActivity` resolved as no longer pending are
   * written back. A still-pending local entry is left as-is.
   */
  async promotePendingActivity(address: string): Promise<void> {
    const storedLog = await loadActivityLog(this.storage, address);
    if (!storedLog.some((entry) => entry.status === "pending")) return;

    const localLog = await this.resolvePendingAoTransfers(address, storedLog);
    if (!localLog.some((entry) => entry.status === "pending")) return;

    const page = await this.getActivity({ address });
    const promoted = page.entries.filter((entry) => entry.status !== "pending");
    const promotedIds = new Set(promoted.map((entry) => entry.txId));

    const overdue = localLog.filter((entry) => entry.status === "pending" && !promotedIds.has(entry.txId) && Date.now() - entry.timestamp >= NEVER_MINED_MS);
    const unmined = new Set<string>();
    if (overdue.length > 0) {
      const ids = overdue.map((entry) => entry.txId).slice(0, 50);
      const settings = await this.loadSettings();
      await queryBlockHeights(ids, settings.gatewayUrl)
        .then((heights) => ids.filter((id) => !heights.has(id)).forEach((id) => unmined.add(id)))
        .catch(() => undefined);
    }
    const settled = new Map<string, ActivityEntry>();
    for (const entry of localLog) {
      const confirmed = promotedIds.has(entry.txId) ? promoted.find((candidate) => candidate.txId === entry.txId) : undefined;
      if (confirmed) settled.set(entry.txId, confirmed);
      else if (unmined.has(entry.txId) && (await this.neverMined(entry))) {
        settled.set(entry.txId, { ...entry, status: "failed", error: NEVER_MINED_ERROR });
      }
    }
    if (settled.size === 0) return;
    await this.settleActivity(address, settled);
    // A settled collectible send or market order changes what the wallet holds.
    if ([...settled.values()].some((entry) => entry.collectible || entry.swap)) await this.collectibles.markStale(address);
  }

  /** Re-reads the stored log before writing. A send recorded while settling was in flight stays in the log. */
  private async settleActivity(address: string, settled: ReadonlyMap<string, ActivityEntry>): Promise<ActivityEntry[]> {
    const written = await updateStored(this.storage, activityLogKey(address), (raw) =>
      parseActivityLog(raw).map((entry) => settled.get(entry.txId) ?? entry),
    );
    return written ?? [];
  }

  /** A pending L1 transaction, AR or token, too old to be mined. A legacy AO send settles from its CU result instead. */
  private async neverMined(entry: ActivityEntry): Promise<boolean> {
    if (entry.status !== "pending" || Date.now() - entry.timestamp < NEVER_MINED_MS) return false;
    if (!entry.token) return true;
    const metadata = await this.storage.get<unknown>(`${TOKEN_METADATA_KEY_PREFIX}${entry.token}`);
    return isValidTokenMetadata(metadata) && metadata.transport === "l1";
  }

  /**
   * Settles pending AO sends from the token process's own evaluated result,
   * not the gateway index. The gateway marks an indexed AO message
   * confirmed even when the process rejected the transfer.
   */
  private async resolvePendingAoTransfers(address: string, localLog: ActivityEntry[]): Promise<ActivityEntry[]> {
    const settled = new Map<string, ActivityEntry>();
    await Promise.all(
      localLog.map(async (entry) => {
        if (entry.status !== "pending" || !entry.token) return;
        const metadata = await this.storage.get<unknown>(`${TOKEN_METADATA_KEY_PREFIX}${entry.token}`);
        if (isValidTokenMetadata(metadata) && metadata.transport === "l1") return;
        const outcome = await getTransferOutcome(entry.txId, entry.token);
        if (outcome.status === "pending") return;
        settled.set(entry.txId, {
          ...entry,
          status: outcome.status,
          error: outcome.status === "failed" ? outcome.error : entry.error,
        });
      }),
    );

    return settled.size > 0 ? this.settleActivity(address, settled) : localLog;
  }

  /** Activity log keys have no separate index. This derives the address set from the wallets list instead. */
  async loadTrackedAddresses(): Promise<string[]> {
    return (await loadWallets(this.storage)).map((wallet) => wallet.address);
  }

  /**
   * What each balance read doesn't include yet. The popup uses this to show
   * what's still available to spend. It isn't applied to the reads
   * themselves, so a dApp still sees the chain's balance. An L1 token send
   * stays outgoing after it is mined until the token reaches its block.
   * It ages out after about 100 minutes if no node answers.
   */
  async getPendingTransfers(req: { address: string }): Promise<PendingTransfer[]> {
    const settings = await this.loadSettings();
    const recent = (entry: ActivityEntry) => Date.now() - entry.timestamp < NEVER_MINED_MS;
    const [log, receipts] = await Promise.all([
      loadActivityLog(this.storage, req.address),
      queryL1TokenReceipts(req.address, settings.gatewayUrl, ACTIVITY_PAGE_LIMIT).catch(() => []),
    ]);
    const sends = log.filter((entry) => entry.type === "send" && entry.status !== "failed" && entry.amount !== null && !entry.collectible && recent(entry));
    const transportOf = new Map<string, TokenTransport | undefined>();
    const [listedReceipts] = await Promise.all([
      this.receiptsForListedTokens(req.address, receipts, settings),
      ...[...new Set(sends.flatMap((entry) => (entry.token ? [entry.token] : [])))].map(async (id) => {
        transportOf.set(id, (await tryTokenMetadata(this.storage, id, settings))?.transport);
      }),
    ]);
    const l1Sends = sends.filter((entry) => entry.token && transportOf.get(entry.token) === "l1");
    const otherSends = sends.filter((entry) => !l1Sends.includes(entry) && entry.status === "pending");
    const incoming = listedReceipts.filter((entry) => entry.timestamp === 0 || recent(entry));

    const arSends = otherSends.filter((entry) => !entry.token);
    const l1Entries = [...l1Sends, ...incoming, ...arSends];
    const swapHeights = new Map<string, number>();
    const l1NodeUrls = await readL1NodeUrls(this.storage);
    const [heights] = await Promise.all([
      queryBlockHeights(
        l1Entries.map((entry) => entry.txId),
        settings.gatewayUrl,
      ).catch(() => new Map<string, number>()),
      ...[...new Set(l1Entries.flatMap((entry) => (entry.token ? [entry.token] : [])))].map(async (id) => {
        for (const node of l1NodeUrls) {
          try {
            swapHeights.set(id, await readTokenSwapHeight(id, node));
            return;
          } catch {
            // try the next node
          }
        }
      }),
    ]);
    const notApplied = (entry: ActivityEntry) => {
      const height = heights.get(entry.txId);
      const swapHeight = swapHeights.get(entry.token ?? "");
      return height === undefined || swapHeight === undefined || swapHeight < height;
    };

    const totals = new Map<string | null, { outgoing: bigint; incoming: bigint }>();
    const add = (entry: ActivityEntry, side: "outgoing" | "incoming") => {
      if (entry.amount === null || !/^\d+$/.test(entry.amount)) return;
      const token = entry.token ?? null;
      const total = totals.get(token) ?? { outgoing: 0n, incoming: 0n };
      total[side] += BigInt(entry.amount);
      totals.set(token, total);
    };
    // A mined AR send is already off the chain's balance.
    const unmined = (entry: ActivityEntry) => !arSends.includes(entry) || !heights.has(entry.txId);
    [...otherSends.filter(unmined), ...l1Sends.filter(notApplied)].forEach((entry) => add(entry, "outgoing"));
    incoming.filter(notApplied).forEach((entry) => add(entry, "incoming"));
    return [...totals].map(([token, total]) => ({
      token,
      outgoing: total.outgoing.toString(),
      incoming: total.incoming.toString(),
    }));
  }
}


export const ACTIVITY_PROMOTION_ALARM_NAME = "gleam:activityPromotion";

const ACTIVITY_PROMOTION_INTERVAL_MINUTES = 1;

export type ActivityPromoter = Pick<ActivityReads, "loadTrackedAddresses" | "promotePendingActivity">;

/** Catches and logs errors per address. One failure never blocks the others. */
export function registerActivityPromotionAlarm(handler: ActivityPromoter, timer: TimerPort): void {
  timer.every(ACTIVITY_PROMOTION_ALARM_NAME, ACTIVITY_PROMOTION_INTERVAL_MINUTES, () => {
    void runActivityPromotionTick(handler);
  });
}

async function runActivityPromotionTick(handler: ActivityPromoter): Promise<void> {
  const addresses = await handler.loadTrackedAddresses();
  await Promise.all(
    addresses.map(async (address) => {
      try {
        await handler.promotePendingActivity(address);
      } catch (error) {
        console.error(`Activity promotion check failed for "${address}":`, error);
      }
    }),
  );
}
