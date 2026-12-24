import { sha256 } from "../models/bytes";
import { BIP39_ENGLISH } from "./bip39-wordlist";

/** 256 bits. Import accepts shorter phrases; Gleam only creates this length. */
const ENTROPY_BYTES = 32;
export const GENERATED_WORD_COUNT = 24;
const WORD_BITS = 11n;
const WORD_MASK = 2047n;
const CHECKSUM_BITS = 8n;

/**
 * A new 24-word BIP-39 phrase. Its entropy comes only from
 * `crypto.getRandomValues`, which throws rather than fall back to
 * something weaker. Every phrase is decoded again and must give back all
 * 256 bits, so a fault on the way to words can't quietly shrink the set
 * of phrases Gleam creates. The caller must not store or log the words.
 */
export async function generateMnemonic(): Promise<string[]> {
  const entropy = crypto.getRandomValues(new Uint8Array(ENTROPY_BYTES));
  try {
    const words = await entropyToMnemonic(entropy);
    if (entropyValue(words) !== bytesValue(entropy)) throw new Error("The new recovery phrase lost some of its randomness.");
    return words;
  } finally {
    entropy.fill(0);
  }
}

/** The BIP-39 words of 32 bytes: the entropy, then the first byte of its SHA-256, in 11-bit groups. */
export async function entropyToMnemonic(entropy: Uint8Array<ArrayBuffer>): Promise<string[]> {
  if (entropy.length !== ENTROPY_BYTES) throw new Error("A 24-word phrase needs 32 bytes.");
  const digest = await sha256(entropy);
  let rest = (bytesValue(entropy) << CHECKSUM_BITS) | BigInt(digest[0]!);
  const words: string[] = [];
  for (let count = 0; count < GENERATED_WORD_COUNT; count++) {
    words.unshift(BIP39_ENGLISH[Number(rest & WORD_MASK)]!);
    rest >>= WORD_BITS;
  }
  return words;
}

function entropyValue(words: readonly string[]): bigint {
  const bits = words.reduce((value, word) => (value << WORD_BITS) | BigInt(BIP39_ENGLISH.indexOf(word)), 0n);
  return bits >> CHECKSUM_BITS;
}

function bytesValue(bytes: Uint8Array): bigint {
  return bytes.reduce((value, byte) => (value << 8n) | BigInt(byte), 0n);
}
