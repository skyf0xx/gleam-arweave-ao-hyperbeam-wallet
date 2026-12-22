import type { Tag } from "../models/tag";
import { ARWEAVE_ID } from "../models/arweave-id";

const ATOMIC = /^(0|[1-9]\d*)$/;

export interface AoTransferMessage {
  processId: string;
  recipient: string;
  /** Atomic units. */
  quantity: string;
}

/**
 * How a data item reads as an AO token transfer. `unreadable` is one
 * that looks like a transfer, with an action tag of "transfer" in any
 * case, but has no single clean reading. It should show as the plain
 * data item it is, with a warning, not as a transfer of nothing.
 */
export type AoTransferMessageReading = ({ kind: "transfer" } & AoTransferMessage) | { kind: "unreadable" };

/**
 * Reads a data item as an AO token transfer, or null when it doesn't
 * look like one at all. A clean read needs `Action`, `Recipient` and
 * `Quantity` in that exact case, since legacy aos matches them that
 * way. A token that lowercases its tags still counts as unreadable,
 * not as no transfer. A tag name given twice, in any case, is also
 * unreadable, since a process could act on either copy.
 */
export function readAoTransferMessage(item: {
  target: string | null | undefined;
  tags: readonly Tag[];
}): AoTransferMessageReading | null {
  if (!item.target || !ARWEAVE_ID.test(item.target)) return null;
  const looksLikeTransfer = item.tags.some(
    (tag) => tag.name.toLowerCase() === "action" && tag.value.toLowerCase() === "transfer",
  );
  if (!looksLikeTransfer) return null;
  const only = (name: string): string | null => {
    const matches = item.tags.filter((tag) => tag.name === name);
    return matches.length === 1 ? matches[0]!.value : null;
  };
  const once = (name: string) => item.tags.filter((tag) => tag.name.toLowerCase() === name).length === 1;
  const recipient = only("Recipient");
  const quantity = only("Quantity");
  if (
    // As in the L1 reader: each Assign-To process would run the same transfer of its own token.
    item.tags.some((tag) => tag.name.toLowerCase() === "assign-to") ||
    !once("action") ||
    !once("recipient") ||
    !once("quantity") ||
    only("Action") !== "Transfer" ||
    recipient === null ||
    !ARWEAVE_ID.test(recipient) ||
    quantity === null ||
    !ATOMIC.test(quantity)
  ) {
    return { kind: "unreadable" };
  }
  return { kind: "transfer", processId: item.target, recipient, quantity };
}
