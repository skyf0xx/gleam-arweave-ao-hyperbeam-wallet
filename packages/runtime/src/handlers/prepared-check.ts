import {
  base64UrlToBytes,
  bytesToBase64Url,
  readDataItemFields,
  type CollectibleRef,
  type CompletePayload,
  type ContentDigest,
  type DeviceSigningSummary,
  type UnsignedPayload,
} from "@gleam/core";
import { collectibleTransferTags, readCollectibleTransfer, COLLECTIBLE_TRANSFER_QUANTITY } from "@gleam/core/src/ao/collectible-transfer.ts";
import { L1_ACTIVATION_WINSTON, l1TransferTags, readL1TokenTransfer } from "@gleam/core/src/ao/l1-transfer.ts";
import { NAME_TARGET_WINSTON, nameTargetTags, readNameTarget } from "@gleam/core/src/ao/name-target.ts";
import { readAoTransferMessage } from "@gleam/core/src/ao/transfer-message.ts";
import { AO_TRANSFER_BODY, aoTransferTags } from "@gleam/core/src/ao/transfer.ts";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { dappError } from "../dapp-error";

// A leading byte order mark is signed like any other character, so the device step keeps it, as the approval screen does.
const textDecoder = new TextDecoder("utf-8", { ignoreBOM: true });

const strictTextDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** How much of a message the device step shows; the dApp's preview already showed it in full. */
const MESSAGE_TEXT_LIMIT = 500;

// Control characters other than tab/newline, and bidi overrides, can make
// shown text differ from the signed bytes, so such a message shows its size.
export const UNSAFE_TEXT = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u;

/** A message's text, cut to `limit` characters, or `null` when it isn't safe to show as text. */
export function messageText(data: Uint8Array, limit = MESSAGE_TEXT_LIMIT): string | null {
  let text: string;
  try {
    text = strictTextDecoder.decode(data);
  } catch {
    return null;
  }
  if (text.length === 0 || UNSAFE_TEXT.test(text.replace(/[\t\n]/g, ""))) return null;
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

export function decodeTransactionTag(tag: { name: string; value: string }): { name: string; value: string } {
  return { name: textDecoder.decode(base64UrlToBytes(tag.name)), value: textDecoder.decode(base64UrlToBytes(tag.value)) };
}

/** `collectibleId` is the collectible the approved preview named, if any. A transfer of 1 shows as a collectible only for that asset, never for a fungible token. */
export function summarize(payload: CompletePayload, collectibleId?: string | null): DeviceSigningSummary {
  if (payload.kind === "message") {
    return { kind: "message", text: messageText(payload.data), size: payload.data.byteLength };
  }
  if (payload.kind === "transaction") {
    const { target, quantity, reward, data_size } = payload.transaction;
    const tags = payload.transaction.tags.map(decodeTransactionTag);
    // The activation winston a token transfer may carry counts in its fee, as the review showed it.
    const withValue = (value: string) => (BigInt(reward) + BigInt(value)).toString();
    const name = readNameTarget({ target, quantity, data_size, tags });
    if (name) return { kind: "nameTarget", carrier: name.carrier, target: name.target, fee: withValue(quantity) };
    const collectible = readCollectibleTransfer({ target, quantity, data_size, tags });
    if (collectible && collectible.assetId === collectibleId) {
      return { kind: "collectibleTransfer", asset: collectible.assetId, recipient: collectible.recipient, fee: withValue(quantity || "0") };
    }
    const tokenTransfer = readL1TokenTransfer({ target, quantity, data_size, tags });
    if (tokenTransfer?.kind === "transfer") {
      return {
        kind: "l1TokenTransfer",
        process: tokenTransfer.processId,
        recipient: tokenTransfer.recipient,
        quantity: tokenTransfer.quantity,
        fee: withValue(tokenTransfer.value),
      };
    }
    return {
      kind: "transaction",
      recipient: target || null,
      quantity,
      fee: reward,
      dataSize: data_size,
      ...(tokenTransfer ? { unreadableTokenTransfer: true } : {}),
    };
  }
  const { target, tags, data } = readDataItemFields(payload.raw);
  const transfer = readAoTransferMessage({ target, tags });
  if (transfer?.kind === "transfer") {
    if (transfer.quantity === COLLECTIBLE_TRANSFER_QUANTITY && transfer.processId === collectibleId) {
      return { kind: "collectibleTransfer", asset: transfer.processId, recipient: transfer.recipient, fee: "0" };
    }
    return { kind: "aoTransfer", process: transfer.processId, recipient: transfer.recipient, quantity: transfer.quantity, dataSize: data.byteLength };
  }
  return {
    kind: "dataItem",
    target: target || null,
    dataSize: data.byteLength,
    ...(transfer ? { unreadableTokenTransfer: true } : {}),
  };
}

function sameTags(actual: Array<{ name: string; value: string }>, expected: Array<{ name: string; value: string }>): boolean {
  return (
    actual.length === expected.length &&
    actual.every((tag, index) => tag.name === expected[index]!.name && tag.value === expected[index]!.value)
  );
}

function normalizedQuantity(quantity: string | undefined): string {
  const trimmed = quantity?.trim() ?? "";
  return trimmed === "" ? "0" : trimmed;
}

export function mismatch(field: string): never {
  throw new Error(userErrorMessage("approvalMismatch", { field }));
}

interface ExpectedTransactionHeader {
  target: string;
  quantity: string;
  tags: Array<{ name: string; value: string }>;
  reward: string;
}

export interface ExpectedTransaction extends ExpectedTransactionHeader {
  data: Uint8Array;
}

function checkTransactionHeader(transaction: (CompletePayload & { kind: "transaction" })["transaction"], expected: ExpectedTransactionHeader): void {
  if (transaction.target !== expected.target) mismatch("recipient");
  if (normalizedQuantity(transaction.quantity) !== normalizedQuantity(expected.quantity)) mismatch("amount");
  if (!sameTags(transaction.tags.map(decodeTransactionTag), expected.tags)) mismatch("tags");
  if (transaction.reward !== expected.reward) mismatch("fee");
}

export function checkTransaction(payload: UnsignedPayload | undefined, expected: ExpectedTransaction): void {
  const transaction = transactionOf(payload).transaction;
  checkTransactionHeader(transaction, expected);
  if (transaction.data !== bytesToBase64Url(expected.data)) mismatch("data");
}

/** A transaction signed without its data. It moves nothing: no target and no AR. */
export function checkHashedTransaction(
  payload: UnsignedPayload | undefined,
  expected: Pick<ExpectedTransaction, "tags" | "reward"> & { digest: ContentDigest },
): void {
  if (payload?.kind !== "hashedTransaction") mismatch("data");
  const { transaction } = payload;
  checkTransactionHeader(transaction, { ...expected, target: "", quantity: "0" });
  const { hash, size } = expected.digest;
  if (transaction.data !== "" || transaction.data_root !== hash || transaction.data_size !== String(size)) mismatch("data");
}

export interface ExpectedDataItem {
  target: string;
  tags: Array<{ name: string; value: string }>;
  data: Uint8Array;
  anchor?: string;
}

function checkDataItemFields(raw: Uint8Array, expected: ExpectedDataItem): void {
  const fields = readDataItemFields(raw);
  if (fields.target !== expected.target) mismatch("target");
  if (!sameTags(fields.tags, expected.tags)) mismatch("tags");
  if (bytesToBase64Url(fields.data) !== bytesToBase64Url(expected.data)) mismatch("data");
  if (expected.anchor !== undefined && fields.anchor !== expected.anchor) mismatch("anchor");
}

export function checkDataItem(payload: UnsignedPayload | undefined, expected: ExpectedDataItem): void {
  checkDataItemFields(dataItemOf(payload), expected);
}

/** A data item signed without its data. It names no target. */
export function checkHashedDataItem(
  payload: UnsignedPayload | undefined,
  expected: Pick<ExpectedDataItem, "tags" | "anchor"> & { digest: ContentDigest },
): void {
  if (payload?.kind !== "hashedDataItem") mismatch("data");
  const { hash, size } = expected.digest;
  if (payload.digest.hash !== hash || payload.digest.size !== size) mismatch("data");
  checkDataItemFields(payload.raw, { ...expected, target: "", data: new Uint8Array() });
}

export function transactionOf(payload: UnsignedPayload | undefined): UnsignedPayload & { kind: "transaction" } {
  if (payload?.kind !== "transaction") throw new Error(dappError("Expected an unsigned transaction to finish."));
  return payload;
}

export function dataItemOf(payload: UnsignedPayload | undefined): Uint8Array {
  if (payload?.kind !== "dataItem") throw new Error(dappError("Expected an unsigned data item to finish."));
  return payload.raw;
}

/** The fields of a send the review showed: a dApp's `transfer` request or the wallet's own send. */
export interface ApprovedTransfer {
  recipient: string;
  amount: string;
  /** `null` for AR. */
  token: string | null;
  fee: string;
  collectible?: Pick<CollectibleRef, "id"> | null;
}

/** The value must be 0, or `L1_ACTIVATION_WINSTON` taken out of the fee for a process with no AR; any other value fails as the amount. */
function l1FeeSplit(payload: UnsignedPayload | undefined, fee: string): { quantity: string; reward: string } {
  const value = normalizedQuantity(transactionOf(payload).transaction.quantity);
  if (value !== "0" && value !== L1_ACTIVATION_WINSTON) mismatch("amount");
  const reward = BigInt(fee) - BigInt(value);
  if (reward < 0n) mismatch("fee");
  return { quantity: value, reward: reward.toString() };
}

/** Throws `approvalMismatch` unless `payload` is exactly the send in `approved`. */
export function assertTransferMatches(approved: ApprovedTransfer, payload: UnsignedPayload | undefined): void {
  if (approved.collectible) {
    checkTransaction(payload, {
      target: approved.collectible.id,
      tags: collectibleTransferTags(approved.recipient),
      data: new Uint8Array(),
      ...l1FeeSplit(payload, approved.fee),
    });
    return;
  }
  if (approved.token === null) {
    checkTransaction(payload, {
      target: approved.recipient,
      quantity: approved.amount,
      tags: [],
      data: new Uint8Array(),
      reward: approved.fee,
    });
    return;
  }
  if (payload?.kind === "transaction") {
    // An arweave-scheduler token takes its transfer as an L1 transaction.
    checkTransaction(payload, {
      target: approved.token,
      tags: l1TransferTags(approved.recipient, approved.amount),
      data: new Uint8Array(),
      ...l1FeeSplit(payload, approved.fee),
    });
    return;
  }
  if (payload?.kind !== "dataItem") mismatch("AO transfer");
  // The named fields first, so the error says which one differs.
  const summary = summarize(payload);
  if (summary.kind !== "aoTransfer") mismatch("AO transfer");
  if (summary.process !== approved.token) mismatch("token");
  if (summary.recipient !== approved.recipient) mismatch("recipient");
  if (summary.quantity !== approved.amount) mismatch("amount");
  checkDataItem(payload, {
    target: approved.token,
    tags: aoTransferTags(approved.recipient, approved.amount),
    data: new TextEncoder().encode(AO_TRANSFER_BODY),
    anchor: "",
  });
}

/** The name change the review showed: `fee` is the reward plus the 1 winston the set carries. */
export interface ApprovedNameTarget {
  carrier: string;
  target: string;
  fee: string;
}

/** Throws `approvalMismatch` unless `payload` is exactly the `set` in `approved`, reward included. */
export function assertNameTargetMatches(approved: ApprovedNameTarget, payload: UnsignedPayload | undefined): void {
  const reward = BigInt(approved.fee) - BigInt(NAME_TARGET_WINSTON);
  if (reward < 0n) mismatch("fee");
  checkTransaction(payload, {
    target: approved.carrier,
    quantity: NAME_TARGET_WINSTON,
    tags: nameTargetTags(approved.target),
    data: new Uint8Array(),
    reward: reward.toString(),
  });
}
