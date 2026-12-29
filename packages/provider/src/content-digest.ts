import { DIGEST_REQUEST_BYTES, isArrayBuffer } from "@gleam/messaging/src/page-protocol.ts";

/**
 * Large uploads are signed by their hash: the wallet has room for the
 * hash, not the file. The page keeps the data and joins it to what comes
 * back. Anything that names a recipient still goes in full, since the
 * wallet has to show it.
 */

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

interface PageTransaction {
  data?: unknown;
  data_root?: unknown;
  data_size?: unknown;
  target?: unknown;
  quantity?: unknown;
  toJSON(): unknown;
}

/**
 * The JSON of an arweave-js transaction without its data, or `null` when
 * the data should go along. Skips `toJSON()` on the data itself, whose
 * base64url is longer than a string can be from about 400 MB.
 */
export function transactionWithoutData(transaction: PageTransaction): unknown {
  const { data, data_root, data_size, target, quantity } = transaction;
  if (!ArrayBuffer.isView(data) || data.byteLength <= DIGEST_REQUEST_BYTES) return null;
  if (target || (quantity && quantity !== "0") || !data_root || String(data_size) !== String(data.byteLength)) return null;
  const header = Object.create(transaction, { data: { value: new Uint8Array(0) } }) as PageTransaction;
  return header.toJSON();
}

interface PageDataItem {
  data?: unknown;
  target?: unknown;
}

function bytesOf(data: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof data === "string") return new TextEncoder().encode(data);
  if (isArrayBuffer(data)) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength);
  return null;
}

/** UTF-8 takes at most three bytes for each unit of a string. */
function largestSize(data: unknown): number {
  if (typeof data === "string") return data.length * 3;
  return isArrayBuffer(data) || ArrayBuffer.isView(data) ? data.byteLength : 0;
}

/** Whether `digestItems` could have anything to do, answered without encoding or hashing. */
export function mayNeedDigests(items: unknown): items is unknown[] {
  if (!Array.isArray(items) || !globalThis.crypto?.subtle) return false;
  return items.reduce<number>((total, item) => total + largestSize((item as PageDataItem | null)?.data), 0) > DIGEST_REQUEST_BYTES;
}

export interface DigestedItems {
  items: unknown[];
  /** Appends each item's data to the signed header the wallet returned for it. */
  join(signed: unknown): unknown;
}

export async function digestItems(items: unknown[]): Promise<DigestedItems> {
  const contents = items.map((item) => bytesOf((item as PageDataItem | null)?.data));
  const total = contents.reduce((sum, bytes) => sum + (bytes?.byteLength ?? 0), 0);
  if (total <= DIGEST_REQUEST_BYTES) return { items, join: (signed) => signed };

  const kept: Array<Uint8Array<ArrayBuffer> | null> = [];
  const sent: unknown[] = [];
  for (const [index, item] of items.entries()) {
    const bytes = contents[index] ?? null;
    if (!bytes || bytes.byteLength === 0 || (item as PageDataItem).target) {
      kept.push(null);
      sent.push(item);
      continue;
    }
    const sha384 = toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-384", bytes)));
    kept.push(bytes);
    sent.push({ ...(item as object), data: undefined, dataDigest: { sha384, size: bytes.byteLength } });
  }
  return {
    items: sent,
    join: (signed) => (Array.isArray(signed) ? signed.map((header: unknown, index) => append(header, kept[index] ?? null)) : signed),
  };
}

function append(header: unknown, data: Uint8Array | null): unknown {
  if (!data || !isArrayBuffer(header)) return header;
  const whole = new Uint8Array(header.byteLength + data.byteLength);
  whole.set(new Uint8Array(header));
  whole.set(data, header.byteLength);
  return whole.buffer;
}
