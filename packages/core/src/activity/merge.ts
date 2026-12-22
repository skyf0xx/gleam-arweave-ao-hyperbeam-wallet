import type { ActivityEntry, ActivityPage } from "../models/activity";
import { tagValue } from "../models/tag";

/**
 * Merges the local optimistic log with one gateway query into a
 * deduplicated, most-recent page, keyed by transaction id. Once the
 * gateway has the entry in a block, its copy wins. Before that, the
 * local status stays. Type, counterparty, amount and token always come
 * from the local entry, never the gateway, so a bad gateway can't change
 * who a send went to. Only status and timestamp come from the gateway.
 * A local entry already marked failed stays failed. That status comes
 * from the AO process's own result, not from whether the gateway has
 * indexed the transaction yet.
 */
export function mergeActivity(
  localLog: ActivityEntry[],
  gatewayEntries: ActivityEntry[],
  limit: number,
): ActivityPage {
  const byTxId = new Map<string, ActivityEntry>();

  for (const entry of localLog) {
    byTxId.set(entry.txId, entry);
  }
  for (const entry of gatewayEntries) {
    const settled = withFailedAoTransferDetection(entry);
    const local = byTxId.get(entry.txId);
    if (!local) {
      byTxId.set(entry.txId, settled);
      continue;
    }
    const timestamp = settled.timestamp > 0 ? settled.timestamp : local.timestamp;
    const collectible = local.collectible ?? settled.collectible;
    const own = {
      type: local.type,
      address: local.address,
      amount: local.amount,
      ...(local.token !== undefined ? { token: local.token } : {}),
    };
    const extra = collectible ? { timestamp, collectible, ...own } : { timestamp, ...own };
    if (local.status === "failed") {
      byTxId.set(entry.txId, { ...settled, ...extra, status: "failed", error: local.error ?? settled.error });
    } else if (settled.status === "pending") {
      byTxId.set(entry.txId, { ...local, timestamp });
    } else {
      byTxId.set(entry.txId, { ...settled, ...extra });
    }
  }

  const merged = [...byTxId.values()].sort((a, b) => b.timestamp - a.timestamp);
  const entries = merged.slice(0, limit);

  return {
    entries,
    cursor: merged.length > limit ? entries[entries.length - 1]?.txId ?? null : null,
  };
}

/**
 * A gateway-indexed AO message only proves it reached the network, not
 * that the process accepted it. An `Error` tag is AO's sign that a
 * handler rejected or threw, so an entry carrying one is marked failed.
 * Tag names and values are matched case-insensitively: gateways don't
 * agree on casing.
 */
function withFailedAoTransferDetection(entry: ActivityEntry): ActivityEntry {
  const isAoProtocol = entry.tags.some(
    (tag) => tag.name.toLowerCase() === "data-protocol" && tag.value.toLowerCase() === "ao",
  );
  if (!isAoProtocol) return entry;

  const error = tagValue(entry.tags, "error", { anyCase: true });
  if (error === undefined) return entry;

  return { ...entry, status: "failed", error };
}
