import type { ArweaveTransactionJson } from "../../arweave/transaction";
import { base64UrlToBytes } from "../../vault/base64";
import { LedgerError } from "./errors";
import { userErrorMessage } from "../../models/user-errors";
import { concatBytes } from "../../models/bytes";

type Bytes = Uint8Array<ArrayBuffer>;

export const LEDGER_CHUNK_SIZE = 200;

const encoder = new TextEncoder();

function u16(value: number, field: string): Bytes {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff) {
    throw new LedgerError("payload-too-large", userErrorMessage("ledgerFieldTooLarge", { field }));
  }
  return new Uint8Array([value >> 8, value & 0xff]);
}

function withLength(bytes: Uint8Array, field: string): Bytes {
  return concatBytes(u16(bytes.byteLength, field), bytes);
}

/**
 * Matches the layout the Arweave Ledger app expects: every field is a
 * two-byte length followed by its bytes. Numbers are sent as decimal
 * text, and ids and keys are decoded from base64url. The data itself is
 * never sent; the device signs over its data root instead.
 */
export function encodeTransactionForLedger(tx: ArweaveTransactionJson): Bytes {
  const tags = tx.tags.flatMap((tag) => [
    withLength(base64UrlToBytes(tag.name), "tag name"),
    withLength(base64UrlToBytes(tag.value), "tag value"),
  ]);
  return concatBytes(
    withLength(encoder.encode(String(tx.format)), "format"),
    withLength(base64UrlToBytes(tx.owner), "owner"),
    withLength(base64UrlToBytes(tx.target), "target"),
    withLength(encoder.encode(String(tx.quantity)), "quantity"),
    withLength(encoder.encode(String(tx.reward)), "reward"),
    withLength(base64UrlToBytes(tx.last_tx), "last_tx"),
    u16(tx.tags.length, "tag count"),
    ...tags,
    withLength(encoder.encode(String(tx.data_size)), "data_size"),
    withLength(base64UrlToBytes(tx.data_root), "data_root"),
  );
}

/** Always returns at least one chunk after `first`, so the final "last chunk" command always gets sent. */
export function ledgerChunks(first: Uint8Array, payload: Uint8Array): Bytes[] {
  const chunks: Bytes[] = [Uint8Array.from(first)];
  for (let offset = 0; offset < payload.byteLength || offset === 0; offset += LEDGER_CHUNK_SIZE) {
    chunks.push(Uint8Array.from(payload.subarray(offset, offset + LEDGER_CHUNK_SIZE)));
  }
  return chunks;
}
