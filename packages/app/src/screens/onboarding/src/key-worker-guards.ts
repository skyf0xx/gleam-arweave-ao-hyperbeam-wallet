import { MNEMONIC_WORD_COUNTS } from "@gleam/core/src/keys/mnemonic.ts";

/**
 * Only the page that created a dedicated worker can message it, and the
 * browser delivers those messages with an empty origin (some engines may
 * use the worker's own). Anything else didn't come from that page.
 */
export function isFromOwner(event: MessageEvent): boolean {
  return event.origin === "" || event.origin === self.location.origin;
}

/** BIP-39 English words are 3 to 8 lowercase letters, in a phrase of 12 to 24. */
export function isPhraseWords(data: unknown): data is string[] {
  return (
    Array.isArray(data) &&
    (MNEMONIC_WORD_COUNTS as readonly number[]).includes(data.length) &&
    data.every((word) => typeof word === "string" && /^[a-z]{3,8}$/u.test(word))
  );
}
