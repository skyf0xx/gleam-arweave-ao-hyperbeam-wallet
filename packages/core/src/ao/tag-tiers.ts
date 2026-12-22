import type { Tag } from "../models/tag";
import { HARMLESS_TAGS, isHarmlessTag } from "./other-tags";
import { ARWEAVE_ID } from "../models/arweave-id";

const EVM_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;

/**
 * Protocol and client tags shown as protocol tags no matter their
 * value, listed by lowercase name. These still count beside a
 * transfer's headline, unlike the tags marked fully harmless elsewhere.
 * `ao-types` is a type annotation, and `reference` is a message counter
 * that isn't always a number.
 */
const PROTOCOL_ANY_VALUE: ReadonlySet<string> = new Set([
  "reference",
  "client",
  "client-version",
  "signing-client",
  "signing-client-version",
  "ao-types",
  "require-codec",
  "accept-bundle",
  "signing-format",
]);

/** `unusual` marks a protocol tag whose value isn't one of the expected ones, and lists what was expected. */
export type AppTag = Tag & { unusual?: { expected: string } };

/**
 * A signed item's tags sorted for reading. Every tag lands in exactly
 * one place: the headline, then addresses, app tags and protocol tags,
 * each kept in signing order.
 */
export interface TagTiers {
  /**
   * The `Action` tag, with `Quantity` beside it, or else a `Type` other
   * than `Message`. A duplicated `Action`, `Quantity` or `Type` never
   * becomes the headline. Every copy stays an app tag instead.
   */
  headline: { tag: Tag; quantity: Tag | null } | null;
  /** Tags whose value is an Arweave or EVM address. */
  addresses: Tag[];
  app: AppTag[];
  /** Protocol tags carrying an expected value. */
  protocol: Tag[];
}

/**
 * The first tag with this exact name, or any case if there's no exact
 * match. HyperBEAM lowercases tag names, while aos matches the exact case.
 */
function byName(tags: readonly Tag[], name: string, accept: (tag: Tag) => boolean = () => true): Tag | null {
  const lower = name.toLowerCase();
  return (
    tags.find((tag) => tag.name === name && accept(tag)) ??
    tags.find((tag) => tag.name.toLowerCase() === lower && accept(tag)) ??
    null
  );
}

function isAddress(value: string): boolean {
  return ARWEAVE_ID.test(value) || EVM_ADDRESS_PATTERN.test(value);
}

/**
 * Sorts tags into the approval screen's tiers. The first `Action` tag
 * heads the item; any other stays an app tag. A tag name given twice,
 * in any case, has no single reading, since a process could act on
 * either copy. So a duplicated `Action` never heads the item, not even
 * falling back to `Type`. A duplicated `Quantity` never sits beside the
 * headline. A duplicated `Type` never heads the item either: every copy
 * stays an app tag, where the reader sees all of them. A `Type` of
 * `Message` doesn't count as a duplicate, since that's the expected
 * value, not a fallback candidate. A protocol tag with an unexpected
 * value never appears among the protocol tags. It moves to app tags and gets marked.
 */
export function tierTags(tags: readonly Tag[]): TagTiers {
  const count = (name: string) => tags.filter((tag) => tag.name.toLowerCase() === name).length;
  const ambiguousAction = count("action") > 1;
  const action = ambiguousAction ? null : byName(tags, "Action");
  const ambiguousType = tags.filter((tag) => tag.name.toLowerCase() === "type" && tag.value !== "Message").length > 1;
  const type = action === null && !ambiguousAction && !ambiguousType ? byName(tags, "Type", (tag) => tag.value !== "Message") : null;
  const quantity = action !== null && count("quantity") === 1 ? byName(tags, "Quantity") : null;
  const headlineTag = action ?? type;

  const tiers: TagTiers = {
    headline: headlineTag === null ? null : { tag: headlineTag, quantity },
    addresses: [],
    app: [],
    protocol: [],
  };
  for (const tag of tags) {
    if (tag === headlineTag || tag === quantity) continue;
    const name = tag.name.toLowerCase();
    const expected = Object.hasOwn(HARMLESS_TAGS, name) ? HARMLESS_TAGS[name] : undefined;
    if (isHarmlessTag(tag) || PROTOCOL_ANY_VALUE.has(name)) tiers.protocol.push(tag);
    else if (expected) tiers.app.push({ ...tag, unusual: { expected: expected.join(" / ") } });
    else if (isAddress(tag.value)) tiers.addresses.push(tag);
    else tiers.app.push(tag);
  }
  return tiers;
}
