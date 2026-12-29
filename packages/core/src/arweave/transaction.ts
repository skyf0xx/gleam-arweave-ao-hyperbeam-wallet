import type { Signer } from "../vault/signer";
import { L1_TOKEN_NODE_URLS } from "../models/network";
import type { Tag } from "../models/tag";
import { base64UrlToBytes, bytesToBase64Url } from "../vault/base64";
import { clientForGateway } from "./client";
import { signRsaPss, verifyRsaPss } from "./rsa-pss";
import { userErrorMessage } from "../models/user-errors";
import { isRecord } from "../models/guards";
import { sha256 } from "../models/bytes";
import { isArweaveId } from "../models/arweave-id";
import type { ContentDigest } from "../models/signing";
import { isSuccessStatus } from "../models/http";

/**
 * Format-2 Arweave transactions, split into build, sign and apply
 * steps. This lets a keyfile and a hardware device sign the exact same
 * unsigned transaction. arweave-js still builds the transaction
 * (anchor, price, data root) and posts it. Only signing moves out.
 */

/**
 * Matches arweave-js's own JSON shape, key order included, so
 * `JSON.stringify` of it is exactly what Keystone expects. Tags and
 * data are base64url. Unsigned, id and signature are empty strings.
 */
export interface ArweaveTransactionJson {
  format: number;
  id: string;
  last_tx: string;
  owner: string;
  tags: Tag[];
  target: string;
  quantity: string;
  data: string;
  data_size: string;
  data_root: string;
  reward: string;
  signature: string;
}

/**
 * The attributes handed to arweave-js's transaction builder. Leaving
 * out reward or last_tx makes it fetch them from the gateway. Leaving
 * out data requires target and quantity instead.
 */
export interface TransactionAttributes {
  data?: Uint8Array;
  target?: string;
  quantity?: string;
  reward?: string;
  last_tx?: string;
}

export interface SignedArweaveTransaction {
  id: string;
  transaction: ArweaveTransactionJson;
}

type Bytes = Uint8Array<ArrayBuffer>;
type Transaction = ReturnType<ReturnType<typeof clientForGateway>["transactions"]["fromRaw"]>;

const SIGNATURE_LENGTH = 512;

let offlineClient: ReturnType<typeof clientForGateway> | undefined;
function fromJson(json: ArweaveTransactionJson): Transaction {
  offlineClient ??= clientForGateway("https://arweave.net");
  return offlineClient.transactions.fromRaw({ ...json, tags: json.tags.map((tag) => ({ ...tag })) });
}

function toJson(transaction: Transaction): ArweaveTransactionJson {
  return {
    format: transaction.format,
    id: transaction.id,
    last_tx: transaction.last_tx,
    owner: transaction.owner,
    tags: transaction.tags.map((tag) => ({ name: tag.name, value: tag.value })),
    target: transaction.target,
    quantity: transaction.quantity,
    data: bytesToBase64Url(transaction.data),
    data_size: transaction.data_size,
    data_root: transaction.data_root,
    reward: transaction.reward,
    signature: transaction.signature,
  };
}

/**
 * Builds an unsigned format-2 transaction for the given owner. Needs
 * no key: arweave-js just fills in the owner field. The gateway serves
 * the anchor and price when the attributes leave them out. Tags are
 * given as plain text and stored as base64url.
 */
export async function buildUnsignedTransaction(
  gatewayUrl: string,
  ownerB64Url: string,
  attributes: TransactionAttributes,
  tags: Tag[] = [],
): Promise<ArweaveTransactionJson> {
  const client = clientForGateway(gatewayUrl);
  const transaction = await client.createTransaction({ ...attributes, owner: ownerB64Url });
  for (const tag of tags) {
    transaction.addTag(tag.name, tag.value);
  }
  return toJson(transaction);
}

/** An unsigned transaction for data only the caller holds: `digest` names it, and `data` stays empty. */
export async function buildHashedTransaction(
  gatewayUrl: string,
  ownerB64Url: string,
  attributes: TransactionAttributes & { reward: string },
  digest: ContentDigest,
  tags: Tag[] = [],
): Promise<ArweaveTransactionJson> {
  const header = await buildUnsignedTransaction(gatewayUrl, ownerB64Url, { ...attributes, data: new Uint8Array(0) }, tags);
  return { ...header, data_root: digest.hash, data_size: String(digest.size) };
}

/** As `transactionSignatureData`, for a transaction whose data isn't here to check its root against. */
export async function hashedTransactionSignatureData(unsigned: ArweaveTransactionJson): Promise<Bytes> {
  if (unsigned.format !== 2 || unsigned.data !== "" || !isArweaveId(unsigned.data_root) || !/^[1-9]\d*$/.test(unsigned.data_size)) {
    throw new Error(userErrorMessage("transactionDataMismatch"));
  }
  return new Uint8Array(await fromJson(unsigned).getSignatureData());
}

/**
 * The hash a signer signs, recomputed from the transaction's fields.
 * The data root is also recomputed from the data itself. A header that
 * doesn't actually describe its own data never gets a signature.
 */
export async function transactionSignatureData(unsigned: ArweaveTransactionJson): Promise<Bytes> {
  if (unsigned.format !== 2) {
    throw new Error(`Only format 2 transactions can be signed, got format ${unsigned.format}.`);
  }
  const transaction = fromJson({ ...unsigned, data_root: "" });
  await transaction.prepareChunks(transaction.data);
  if (transaction.data_root !== unsigned.data_root || String(transaction.data.byteLength) !== unsigned.data_size) {
    throw new Error(userErrorMessage("transactionDataMismatch"));
  }
  return new Uint8Array(await transaction.getSignatureData());
}

function sameOwner(a: string, b: string): boolean {
  try {
    return bytesToBase64Url(base64UrlToBytes(a)) === bytesToBase64Url(base64UrlToBytes(b));
  } catch {
    return false;
  }
}

export async function verifyTransactionSignature(
  unsigned: ArweaveTransactionJson,
  signature: Uint8Array,
  ownerB64Url: string,
  signatureData = transactionSignatureData,
): Promise<boolean> {
  if (signature.byteLength !== SIGNATURE_LENGTH || !sameOwner(unsigned.owner, ownerB64Url)) return false;
  let message: Bytes;
  try {
    message = await signatureData(unsigned);
  } catch {
    return false;
  }
  return verifyRsaPss(ownerB64Url, message, new Uint8Array(signature));
}

export async function applyTransactionSignature(
  unsigned: ArweaveTransactionJson,
  signature: Uint8Array,
  expectedOwner: string,
  signatureData = transactionSignatureData,
): Promise<SignedArweaveTransaction> {
  if (!(await verifyTransactionSignature(unsigned, signature, expectedOwner, signatureData))) {
    throw new Error(userErrorMessage("transactionSignatureMismatch"));
  }
  const id = bytesToBase64Url(await sha256(new Uint8Array(signature)));
  return { id, transaction: { ...unsigned, id, signature: bytesToBase64Url(signature) } };
}

export async function signTransactionWithSigner(
  unsigned: ArweaveTransactionJson,
  signer: Signer,
  signatureData = transactionSignatureData,
): Promise<Bytes> {
  if (!sameOwner(unsigned.owner, signer.owner)) {
    throw new Error(userErrorMessage("transactionOwnerMismatch"));
  }
  return signRsaPss(signer, await signatureData(unsigned));
}

export async function postTransaction(gatewayUrl: string, signed: ArweaveTransactionJson): Promise<{ status: number; statusText: string }> {
  const client = clientForGateway(gatewayUrl);
  const response = await client.transactions.post(fromJson(signed));
  return { status: response.status, statusText: rejectionReason(response.statusText) };
}

/**
 * arweave-js puts a rejection's parsed JSON body in `statusText` when
 * it has no error field. arweave.net answers with its whole response
 * as JSON, with the real reason under `body`.
 */
function rejectionReason(statusText: unknown): string {
  if (typeof statusText === "string") return statusText;
  if (isRecord(statusText)) {
    for (const field of ["error", "body"] as const) {
      const value = statusText[field];
      if (typeof value === "string" && value !== "") return value;
    }
    return JSON.stringify(statusText);
  }
  return String(statusText);
}

const BROADCAST_RETRY_DELAYS_MS = [1_000, 2_000];

/** A 400 means the network judged the transaction. These codes don't, so a retry can still succeed. */
function worthRetrying(status: number): boolean {
  return status === 404 || status === 408 || status === 429 || status >= 500;
}

/**
 * Posts a signed transaction, retrying when the gateway fell over
 * rather than actually judged the transaction bad. arweave.net routes
 * each request to one of several backends, and one can fail while the
 * next accepts the same post. Tries the gateway first, then the known
 * L1 nodes.
 *
 * Every attempt sends the same signed bytes, so nothing can be spent
 * twice. A node answers success for a transaction it already has.
 * Returns the gateway's last answer if nothing accepts it, and throws
 * only if no attempt got any answer at all.
 */
export async function broadcastTransaction(
  gatewayUrl: string,
  signed: ArweaveTransactionJson,
  retryDelaysMs: readonly number[] = BROADCAST_RETRY_DELAYS_MS,
): Promise<{ status: number; statusText: string }> {
  let gatewayAnswer: { status: number; statusText: string } | undefined;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
    try {
      gatewayAnswer = await postTransaction(gatewayUrl, signed);
      if (!worthRetrying(gatewayAnswer.status)) return gatewayAnswer;
    } catch (error) {
      lastError = error;
    }
    const delayMs = retryDelaysMs[attempt];
    if (delayMs !== undefined) await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  for (const node of L1_TOKEN_NODE_URLS) {
    try {
      const response = await postTransaction(node, signed);
      if (isSuccessStatus(response.status)) return response;
    } catch {
      // Try the next node. The gateway's answer is the one worth reporting in the end.
    }
  }
  if (gatewayAnswer) return gatewayAnswer;
  throw lastError;
}