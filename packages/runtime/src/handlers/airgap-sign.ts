import { z } from "zod";
import {
  airgapFingerprint,
  ARWEAVE_ID,
  base64UrlToBytes,
  bytesToBase64Url,
  readDataItemFields,
  signPayloadWithSigner,
  type AirgapSignRequest,
  type AirgapSignReview,
  type StoragePort,
  type Tag,
  type UnsignedPayload,
} from "@gleam/core";
import { isPointsMessage } from "@gleam/core/src/points/index.ts";
import { dataItemOwner } from "@gleam/core/src/arweave/data-item.ts";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { dappError } from "../dapp-error";
import { loadWallets, requireWallet } from "../stored-data";
import { loadAirgapMode } from "./airgap";
import type { KeySession } from "./key-session";
import { decodeTransactionTag, messageText, summarize } from "./prepared-check";

/*
 * The phone's half of a Keystone-style QR signature. A scanned request is
 * read and checked here, and the review is built from the very payload
 * that is kept for signing, so the phone signs only what it showed.
 */

/** Every Arweave signature is RSA-PSS with a 32-byte salt. A request for any other length can't be met. */
const SALT_LENGTH = 32;

/** As many bytes of a binary message or data as the review shows in hex; "Show all" covers the rest. */
const MESSAGE_HEX_BYTES = 500;

const ATOMIC = /^\d+$/;

/**
 * The transaction JSON a Keystone request carries: the unsigned format-2
 * transaction with its owner. Fields outside the schema are dropped, so
 * what is signed is exactly what was parsed and shown.
 */
const transactionSchema = z.object({
  format: z.literal(2),
  id: z.string(),
  last_tx: z.string(),
  owner: z.string(),
  tags: z.array(z.object({ name: z.string(), value: z.string() })),
  target: z.union([z.literal(""), z.string().regex(ARWEAVE_ID)]),
  quantity: z.string().regex(ATOMIC),
  data: z.string(),
  data_size: z.string().regex(ATOMIC),
  data_root: z.string(),
  reward: z.string().regex(ATOMIC),
  signature: z.string(),
});

const strictUtf8 = new TextDecoder("utf-8", { fatal: true });

export class AirgapRequestError extends Error {
  constructor(
    readonly reason: "wrong-account" | "unsupported",
    message: string,
  ) {
    super(dappError(message));
    this.name = "AirgapRequestError";
  }
}

interface Pending {
  id: string;
  walletId: string;
  payload: UnsignedPayload;
}

function sameKey(a: string, b: string): boolean {
  return bytesToBase64Url(base64UrlToBytes(a)) === bytesToBase64Url(base64UrlToBytes(b));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * The payload a request asks to sign, refused unless it names `owner`. Throws on anything unreadable.
 *
 * A Points message is refused as the page tier refuses it: Gleam never
 * sends one here, since a Keystone wallet proves ownership with the
 * `Gleam-Points` transaction instead, which the phone still signs.
 */
function readPayload(kind: AirgapSignRequest["kind"], bytes: Uint8Array<ArrayBuffer>, owner: string): UnsignedPayload {
  if (kind === "message") {
    if (isPointsMessage(bytes)) throw new AirgapRequestError("unsupported", "Gleam Points messages can only be signed from Gleam itself.");
    return { kind: "message", data: bytes };
  }
  if (kind === "dataItem") {
    readDataItemFields(bytes);
    if (!sameKey(dataItemOwner(bytes), owner)) throw new AirgapRequestError("wrong-account", "The data item names another owner.");
    return { kind: "dataItem", raw: bytes };
  }
  const transaction = transactionSchema.parse(JSON.parse(strictUtf8.decode(bytes)));
  if (!sameKey(transaction.owner, owner)) throw new AirgapRequestError("wrong-account", "The transaction names another owner.");
  return { kind: "transaction", transaction };
}

/**
 * The phone is the one review on the offline device, so a message cut for
 * its preview also carries the whole of it, in the same form, for "Show all".
 */
function messageReview(data: Uint8Array): Pick<AirgapSignReview, "messageHex" | "messageFull"> {
  const preview = messageText(data);
  if (preview !== null) {
    const full = messageText(data, Infinity)!;
    return full === preview ? {} : { messageFull: full };
  }
  const cut = data.byteLength > MESSAGE_HEX_BYTES;
  return { messageHex: toHex(data.slice(0, MESSAGE_HEX_BYTES)) + (cut ? "…" : ""), ...(cut ? { messageFull: toHex(data) } : {}) };
}

/**
 * A data item's or transaction's data, shown as a message is: the phone is
 * the one review on the offline device, so it signs only data it showed.
 */
function dataReview(payload: UnsignedPayload): Pick<AirgapSignReview, "dataPreview" | "dataFull"> {
  if (payload.kind === "message") return {};
  const data = payload.kind === "dataItem" ? readDataItemFields(payload.raw).data : base64UrlToBytes(payload.transaction.data);
  if (data.byteLength === 0) return {};
  const text = messageText(data);
  if (text !== null) {
    const full = messageText(data, Infinity)!;
    return { dataPreview: text, ...(full === text ? {} : { dataFull: full }) };
  }
  const cut = data.byteLength > MESSAGE_HEX_BYTES;
  return { dataPreview: toHex(data.slice(0, MESSAGE_HEX_BYTES)) + (cut ? "…" : ""), ...(cut ? { dataFull: toHex(data) } : {}) };
}

function payloadTags(payload: UnsignedPayload): Tag[] {
  if (payload.kind === "transaction") return payload.transaction.tags.map(decodeTransactionTag);
  if (payload.kind === "dataItem") return readDataItemFields(payload.raw).tags;
  return [];
}

export class AirgapSignHandler {
  /** One request at a time: scanning another replaces it. Memory only, so a restart drops it. */
  private pending: Pending | null = null;

  constructor(
    private readonly storage: StoragePort,
    private readonly keySession: Pick<KeySession, "getSigner">,
  ) {}

  /**
   * Reads a scanned request and keeps it for `sign`. Throws
   * `AirgapRequestError` for a request this wallet can't sign: another
   * account, a salt length or format it doesn't support, or bytes that
   * don't parse.
   */
  async prepare(req: AirgapSignRequest): Promise<AirgapSignReview> {
    await this.requireAirgapMode();
    const wallet = requireWallet(await loadWallets(this.storage), req.walletId);
    if (wallet.method !== "jwk") throw new AirgapRequestError("unsupported", "Only a keyfile wallet signs in Airgap mode.");
    if (req.xfp.toLowerCase() !== (await airgapFingerprint(wallet.publicKey))) {
      throw new AirgapRequestError("wrong-account", "The request is for another account.");
    }
    if (req.saltLength !== SALT_LENGTH) throw new AirgapRequestError("unsupported", "The request asks for another salt length.");

    let payload: UnsignedPayload;
    let review: Omit<AirgapSignReview, "id">;
    try {
      payload = readPayload(req.kind, base64UrlToBytes(req.data), wallet.publicKey);
      const summary = summarize(payload);
      review = { summary, tags: payloadTags(payload), ...(payload.kind === "message" ? messageReview(payload.data) : dataReview(payload)) };
    } catch (error) {
      if (error instanceof AirgapRequestError) throw error;
      throw new AirgapRequestError("unsupported", "The request couldn't be read.");
    }

    const id = crypto.randomUUID();
    this.pending = { id, walletId: wallet.id, payload };
    return { id, ...review };
  }

  /** Signs the request `prepare` returned `id` for, once. Returns the raw base64url signature. */
  async sign({ id }: { id: string }): Promise<{ signature: string }> {
    await this.requireAirgapMode();
    const pending = this.pending;
    if (pending?.id !== id) throw new Error(dappError("That request is no longer waiting to be signed."));
    this.pending = null;
    const signer = await this.keySession.getSigner(pending.walletId);
    if (!signer) throw new Error(userErrorMessage("walletLocked", { wallet: pending.walletId }));
    return { signature: bytesToBase64Url(await signPayloadWithSigner(pending.payload, signer)) };
  }

  discard({ id }: { id: string }): void {
    if (this.pending?.id === id) this.pending = null;
  }

  private async requireAirgapMode(): Promise<void> {
    if (!(await loadAirgapMode(this.storage)).enabled) throw new Error(dappError("Airgap mode is off."));
  }
}
