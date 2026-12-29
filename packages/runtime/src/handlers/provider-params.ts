import { base64UrlToBytes, type ContentDigest, normalizeEncryptAlgorithm, type EncryptAlgorithm, errorMessage, isArweaveId } from "@gleam/core";
import { decodeTaggedBinary, DIGEST_REQUEST_BYTES, encodeTaggedBinary, isArrayBuffer } from "@gleam/messaging/src/page-protocol.ts";
import { dappError } from "../dapp-error";

export type HashAlgorithm = "SHA-256" | "SHA-384" | "SHA-512";

const HASH_ALGORITHMS: readonly HashAlgorithm[] = ["SHA-256", "SHA-384", "SHA-512"];

export type ProviderArgs = Record<string, unknown>;

export function decodeProviderParams(params: unknown): ProviderArgs {
  const decoded = decodeTaggedBinary(params);
  if (decoded === null || decoded === undefined) return {};
  if (typeof decoded !== "object" || Array.isArray(decoded)) {
    throw new Error(dappError("Provider call parameters must be an object."));
  }
  return decoded as ProviderArgs;
}

/** Binary results go back tagged, because extension messaging is JSON-only. */
export function encodeProviderResult(result: unknown): unknown {
  return encodeTaggedBinary(result);
}

/** `strings` says how a string is accepted, if at all: Wander's `encrypt` takes UTF-8 text, `verifyMessage` a base64url signature. */
export function readBytes(
  value: unknown,
  name: string,
  strings: "reject" | "utf8" | "base64url" = "reject",
): Uint8Array<ArrayBuffer> {
  const tooLarge = (bytes: number) => {
    if (bytes > REQUEST_BYTES_LIMIT) {
      throw new Error(dappError("Gleam refused this request because it is too large to hold for approval."));
    }
  };
  if (ArrayBuffer.isView(value)) {
    tooLarge(value.byteLength);
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice();
  }
  if (isArrayBuffer(value)) {
    tooLarge(value.byteLength);
    return new Uint8Array(value).slice();
  }
  if (typeof value === "string") tooLarge(value.length);
  if (typeof value === "string" && strings === "utf8") {
    const bytes = new TextEncoder().encode(value);
    tooLarge(bytes.byteLength);
    return bytes;
  }
  if (typeof value === "string" && strings === "base64url") {
    try {
      return base64UrlToBytes(value);
    } catch {
      throw new Error(dappError(`"${name}" is not valid base64url.`));
    }
  }
  throw new Error(dappError(`"${name}" must be an ArrayBuffer or Uint8Array.`));
}

function readOptions(options: unknown, method: string): Record<string, unknown> | undefined {
  if (options === undefined || options === null) return undefined;
  if (typeof options !== "object" || Array.isArray(options)) {
    throw new Error(dappError(`${method} options must be an object.`));
  }
  return options as Record<string, unknown>;
}

export function readHashAlgorithm(options: unknown, method: string): HashAlgorithm | undefined {
  const hashAlgorithm = readOptions(options, method)?.hashAlgorithm;
  if (hashAlgorithm === undefined) return undefined;
  if (!HASH_ALGORITHMS.includes(hashAlgorithm as HashAlgorithm)) {
    throw new Error(dappError(`${method} does not support hashAlgorithm "${typeof hashAlgorithm === "string" ? hashAlgorithm : typeof hashAlgorithm}". Use SHA-256, SHA-384 or SHA-512.`));
  }
  return hashAlgorithm as HashAlgorithm;
}

/** Wander's deprecated `{ algorithm, hash, salt }` form uses a hybrid RSA+AES construction this wallet doesn't implement, and is rejected rather than silently encrypted some other way. */
export function readEncryptAlgorithm(options: unknown, method: "encrypt" | "decrypt"): EncryptAlgorithm {
  const algorithm = readOptions(options, method);
  if (!algorithm) {
    throw new Error(dappError(`${method} requires an algorithm, for example { name: "RSA-OAEP" }.`));
  }
  if (typeof algorithm.name !== "string" && typeof algorithm.algorithm === "string") {
    throw new Error(
      dappError(
        `${method} does not support the deprecated { algorithm, hash, salt } options. Pass WebCrypto params such as { name: "RSA-OAEP" }.`,
      ),
    );
  }
  try {
    return normalizeEncryptAlgorithm(algorithm);
  } catch (error) {
    throw new Error(dappError(`${method}: ${errorMessage(error)}`));
  }
}

export interface ProviderTransaction {
  data: Uint8Array<ArrayBuffer>;
  /** Set when the page kept the data and sent its `data_root` and size; `data` is then empty. */
  digest?: ContentDigest;
  /** Decoded to UTF-8 text. */
  tags: Array<{ name: string; value: string }>;
  target?: string;
  quantity?: string;
  reward?: string;
  last_tx?: string;
}

/** Matches `PENDING_BYTES_PER_ORIGIN` in `approval.ts`; counted as bytes are read, so an oversized request is refused before decoding all of it. */
const REQUEST_BYTES_LIMIT = 2 * 1024 * 1024;

type SpendBytes = (bytes: number) => void;

function requestBudget(): SpendBytes {
  let used = 0;
  return (bytes) => {
    used += bytes;
    if (used > REQUEST_BYTES_LIMIT) {
      throw new Error(dappError("Gleam refused this request because it is too large to hold for approval."));
    }
  };
}

const SHA384_BYTES = 48;
const DATA_ROOT_BYTES = 32;

function readDigest(hash: unknown, size: unknown, hashBytes: number, method: string): ContentDigest {
  if (typeof hash !== "string" || decodeBase64Url(hash, "the data's hash", method).byteLength !== hashBytes) {
    throw new Error(dappError(`${method}: the data's hash must be ${hashBytes} bytes of base64url.`));
  }
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0) {
    throw new Error(dappError(`${method}: the data's size must be a whole number of bytes.`));
  }
  return { hash, size };
}

/** Gleam can show a smaller request's contents, so it has to be sent them. */
function requireDigestSize(total: number, method: string): void {
  if (total <= DIGEST_REQUEST_BYTES) {
    throw new Error(dappError(`${method}: send the data itself unless the request holds over ${DIGEST_REQUEST_BYTES} bytes.`));
  }
}

const ATOMIC_AMOUNT_PATTERN = /^\d+$/;

/** An AO process id, which has the same shape as an Arweave address. */
export function readProcessId(value: unknown, method: string): string {
  if (typeof value !== "string" || !isArweaveId(value)) {
    throw new Error(dappError(`${method}: id must be an AO process id (43 base64url characters).`));
  }
  return value;
}

function decodeBase64Url(value: string, what: string, method: string): Uint8Array<ArrayBuffer> {
  try {
    return base64UrlToBytes(value);
  } catch {
    throw new Error(dappError(`${method}: ${what} is not valid base64url.`));
  }
}

function decodeTagText(value: unknown, method: string): string {
  if (typeof value !== "string") {
    throw new Error(dappError(`${method}: every tag needs a string name and value.`));
  }
  const bytes = decodeBase64Url(value, "a tag", method);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(dappError(`${method}: tags must be UTF-8 text.`));
  }
}

/** arweave-js's `Transaction` defaults unset fields to `""`, so an empty string means "not set". */
function readOptionalString(value: unknown, field: string, method: string, subject = "transaction"): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new Error(dappError(`${method}: ${subject} ${field} must be a string.`));
  return value;
}

function readAtomicAmount(value: unknown, field: string, method: string): string | undefined {
  const amount = readOptionalString(value, field, method);
  if (amount !== undefined && !ATOMIC_AMOUNT_PATTERN.test(amount)) {
    throw new Error(dappError(`${method}: transaction ${field} must be a whole number of Winston.`));
  }
  return amount;
}

/** The provider sends arweave-js's `Transaction.toJSON()`, where `data` and each tag are base64url; a plain object may carry `data` as bytes instead. */
export function readTransaction(value: unknown, method: "sign" | "dispatch"): ProviderTransaction {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(dappError(`${method} requires a transaction.`));
  }
  const transaction = value as Record<string, unknown>;
  const spend = requestBudget();

  let data: Uint8Array<ArrayBuffer>;
  if (transaction.data === undefined || transaction.data === null) {
    data = new Uint8Array(0);
  } else if (typeof transaction.data === "string") {
    spend(Math.floor((transaction.data.length * 3) / 4));
    data = decodeBase64Url(transaction.data, "transaction data", method);
  } else {
    data = readBytes(transaction.data, "data");
    spend(data.byteLength);
  }

  if (transaction.tags !== undefined && !Array.isArray(transaction.tags)) {
    throw new Error(dappError(`${method}: transaction tags must be an array.`));
  }
  const rawTags = (transaction.tags as unknown[] | undefined) ?? [];
  spend(rawTags.length);
  const tags = rawTags.map((tag) => {
    if (tag === null || typeof tag !== "object") {
      throw new Error(dappError(`${method}: every tag needs a string name and value.`));
    }
    const { name, value: tagValue } = tag as { name?: unknown; value?: unknown };
    const decoded = { name: decodeTagText(name, method), value: decodeTagText(tagValue, method) };
    spend(decoded.name.length + decoded.value.length);
    return decoded;
  });

  const target = readOptionalString(transaction.target, "target", method);
  if (target !== undefined && !isArweaveId(target)) {
    throw new Error(dappError(`${method}: transaction target must be an Arweave address.`));
  }

  // "0" is a default-constructed arweave-js Transaction's reward, never accepted by the network; the gateway's price is fetched instead.
  const reward = readAtomicAmount(transaction.reward, "reward", method);

  // arweave-js decodes last_tx strictly and would otherwise throw a bare "Invalid character" DOMException while signing.
  const lastTx = readOptionalString(transaction.last_tx, "last_tx", method);
  if (lastTx !== undefined) decodeBase64Url(lastTx, "transaction last_tx", method);

  const quantity = readAtomicAmount(transaction.quantity, "quantity", method);
  // AR moved to no one has no recipient for the approval preview to show, and the Ledger app refuses the same shape.
  if (target === undefined && quantity !== undefined && BigInt(quantity) > 0n) {
    throw new Error(dappError(`${method}: a transaction with a quantity needs a target.`));
  }

  // Signing these without the data would sign an empty upload.
  let digest: ContentDigest | undefined;
  const dataSize = readAtomicAmount(transaction.data_size, "data_size", method);
  if (data.byteLength === 0 && dataSize !== undefined && BigInt(dataSize) > 0n) {
    if (method === "dispatch") throw new Error(dappError("dispatch needs the transaction's data."));
    if (target !== undefined) throw new Error(dappError("sign needs the data of a transaction with a target."));
    digest = readDigest(transaction.data_root, Number(dataSize), DATA_ROOT_BYTES, method);
    requireDigestSize(digest.size, method);
  }

  return {
    data,
    ...(digest ? { digest } : {}),
    tags,
    target,
    quantity,
    reward: reward === "0" ? undefined : reward,
    last_tx: lastTx,
  };
}

export interface ProviderDataItem {
  data: Uint8Array<ArrayBuffer>;
  /** Set when the page kept the data and sent its SHA-384 and size as `dataDigest`; `data` is then empty. */
  digest?: ContentDigest;
  /** Plain UTF-8 text, as Wander takes them. */
  tags: Array<{ name: string; value: string }>;
  target?: string;
  anchor?: string;
}

/** ANS-104 stores the anchor as its raw 32 bytes, and arbundles encodes the string as UTF-8. */
const ANCHOR_BYTES = 32;

function readItemDigest(item: Record<string, unknown>, method: string): ContentDigest | undefined {
  if (item.dataDigest === undefined || item.dataDigest === null) return undefined;
  if (item.data !== undefined && item.data !== null) {
    throw new Error(dappError(`${method}: a data item takes data or dataDigest, not both.`));
  }
  if (typeof item.dataDigest !== "object") throw new Error(dappError(`${method}: dataDigest must be an object.`));
  const { sha384, size } = item.dataDigest as { sha384?: unknown; size?: unknown };
  return readDigest(sha384, size, SHA384_BYTES, method);
}

function checkDigestTotal(items: ProviderDataItem[], method: string): void {
  if (!items.some((item) => item.digest)) return;
  requireDigestSize(items.reduce((total, item) => total + (item.digest?.size ?? item.data.byteLength), 0), method);
}

export function readDataItem(value: unknown, method: "signDataItem" | "batchSignDataItem"): ProviderDataItem {
  const item = readItem(value, method, requestBudget());
  checkDigestTotal([item], method);
  return item;
}

/** `data` is UTF-8 text or bytes; tags are plain `{ name, value }` text, not base64url like a transaction's. */
function readItem(value: unknown, method: "signDataItem" | "batchSignDataItem", spend: SpendBytes): ProviderDataItem {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(dappError(`${method} requires a data item object.`));
  }
  const item = value as Record<string, unknown>;

  const digest = readItemDigest(item, method);
  if (!digest && (item.data === undefined || item.data === null)) {
    throw new Error(dappError(`${method}: the data item needs data.`));
  }
  if (typeof item.data === "string") spend(item.data.length);
  const data = digest
    ? new Uint8Array(0)
    : typeof item.data === "string"
      ? new TextEncoder().encode(item.data)
      : readBytes(item.data, "data");
  if (typeof item.data !== "string") spend(data.byteLength);

  if (item.tags !== undefined && item.tags !== null && !Array.isArray(item.tags)) {
    throw new Error(dappError(`${method}: data item tags must be an array.`));
  }
  const rawTags = (item.tags as unknown[] | null | undefined) ?? [];
  spend(rawTags.length);
  const tags = rawTags.map((tag) => {
    const { name, value: tagValue } = (tag ?? {}) as { name?: unknown; value?: unknown };
    if (typeof name !== "string" || typeof tagValue !== "string") {
      throw new Error(dappError(`${method}: every tag needs a string name and value.`));
    }
    spend(name.length + tagValue.length);
    return { name, value: tagValue };
  });

  const target = readOptionalString(item.target, "target", method, "data item");
  if (target !== undefined && !isArweaveId(target)) {
    throw new Error(dappError(`${method}: data item target must be an Arweave address.`));
  }
  // A message to a process can act on its data, so the approval has to be able to show it.
  if (target !== undefined && digest) throw new Error(dappError(`${method}: a data item with a target needs its data.`));

  const anchor = readOptionalString(item.anchor, "anchor", method, "data item");
  if (anchor !== undefined && new TextEncoder().encode(anchor).byteLength !== ANCHOR_BYTES) {
    throw new Error(dappError(`${method}: data item anchor must be ${ANCHOR_BYTES} bytes.`));
  }

  return { data, ...(digest ? { digest } : {}), tags, target, anchor };
}

export function readDataItems(value: unknown): ProviderDataItem[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(dappError("batchSignDataItem requires a non-empty array of data items."));
  }
  const spend = requestBudget();
  spend(value.length);
  const items = value.map((item) => readItem(item, "batchSignDataItem", spend));
  checkDigestTotal(items, "batchSignDataItem");
  return items;
}
