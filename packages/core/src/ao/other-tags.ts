import type { Tag } from "../models/tag";

/**
 * Which reader a signing preview's headline came from. `ao` reads an AO
 * transfer message. `l1` reads an L1 token transfer, collectibles
 * included. `plain` means the headline reads only the target and
 * quantity, nothing else.
 */
export type TransferTagReader = "ao" | "l1" | "plain";

/** Matched exactly, the same way aos does. */
export const AO_TRANSFER_TAG_NAMES: readonly string[] = ["Action", "Recipient", "Quantity"];
/** Matched in any case, the same way the scheduler does. */
export const L1_TRANSFER_TAG_NAMES: readonly string[] = ["action", "recipient", "quantity"];

/**
 * Protocol and client tags that every AO message carries and no token
 * acts on, listed by lowercase name with the values that count as
 * harmless (`null` means any value counts). `ao.TN.1` is the legacy
 * testnet variant, `ao.N.1` is HyperBEAM's. These are left out of the
 * extra-tag count so that count stays short enough to read. A `Type:
 * Process` tag or an unlisted `Data-Protocol` value still counts, since
 * AO routes messages on them. A name the transfer readers already use
 * (`Action`, `Recipient`, `Quantity`, `Assign-To`) must never appear here.
 */
export const HARMLESS_TAGS: Readonly<Record<string, readonly string[] | null>> = {
  "data-protocol": ["ao"],
  variant: ["ao.TN.1", "ao.N.1"],
  type: ["Message"],
  sdk: null,
  "content-type": null,
};

export function isHarmlessTag(tag: Tag): boolean {
  const name = tag.name.toLowerCase();
  if (!Object.hasOwn(HARMLESS_TAGS, name)) return false;
  const values = HARMLESS_TAGS[name];
  return values === null || values?.includes(tag.value) === true;
}

// Shown next to the preview's headline, never only under Details.
export function otherTags(tags: readonly Tag[], reader: TransferTagReader): Tag[] {
  const consumed = (tag: Tag) =>
    reader === "ao"
      ? AO_TRANSFER_TAG_NAMES.includes(tag.name)
      : reader === "l1"
        ? L1_TRANSFER_TAG_NAMES.includes(tag.name.toLowerCase())
        : false;
  return tags.filter((tag) => !consumed(tag) && !isHarmlessTag(tag));
}
