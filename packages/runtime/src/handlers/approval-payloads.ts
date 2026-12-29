import {
  applySignature,
  capabilitiesFor,
  finishDataItem,
  finishDispatch,
  finishSignTransaction,
  prepareDataItem,
  prepareDispatch,
  prepareHashedDataItem,
  prepareHashedTransaction,
  prepareSignTransaction,
  type CompletePayload,
  type DataItemInput,
  type UnsignedPayload,
  type WalletMethod,
} from "@gleam/core";
import { dappError } from "../dapp-error";
import type { SigningRequestInput } from "./approval-types";
import { toArrayBuffer, transactionInputOf } from "./approval-prepared";
import { dataItemOf, transactionOf } from "./prepared-check";

/** The devices hash the data themselves: a Ledger takes 16 KB of it, a Keystone what fits in a QR. */
export const HARDWARE_FILE_TOO_LARGE = dappError("This file is too large for a hardware wallet to sign.");

export function isCompletePayload(payload: UnsignedPayload): payload is CompletePayload {
  return payload.kind !== "hashedTransaction" && payload.kind !== "hashedDataItem";
}

function requireGatewayUrl(input: SigningRequestInput): string {
  if (!input.gatewayUrl) {
    throw new Error(dappError(`"${input.kind}" requires a gateway URL to construct the transaction.`));
  }
  return input.gatewayUrl;
}

function prepareItem(owner: string, item: DataItemInput): UnsignedPayload {
  const { digest } = item;
  return digest ? prepareHashedDataItem(owner, { ...item, digest }) : { kind: "dataItem", raw: prepareDataItem(owner, item) };
}

/** Builds what a dApp's signing request will sign, for a keyfile and a device alike. */
export async function prepareDappPayloads(
  owner: string,
  method: WalletMethod,
  input: SigningRequestInput,
): Promise<UnsignedPayload[]> {
  switch (input.kind) {
    case "sign": {
      const transaction = transactionInputOf(input);
      const { digest, reward } = transaction;
      if (digest) {
        if (reward === undefined) throw new Error(dappError("A transaction signed by its hash needs a reward."));
        return [await prepareHashedTransaction(requireGatewayUrl(input), owner, { ...transaction, digest, reward })];
      }
      return [{ kind: "transaction", transaction: await prepareSignTransaction(requireGatewayUrl(input), owner, transaction) }];
    }
    case "dispatch": {
      const { dispatchViaBundler: viaBundler } = capabilitiesFor(method);
      return [await prepareDispatch(requireGatewayUrl(input), owner, transactionInputOf(input), { viaBundler })];
    }
    case "signDataItem": {
      const [dataItem] = input.dataItems ?? [];
      if (!dataItem) throw new Error(dappError("signDataItem requires a data item."));
      return [prepareItem(owner, dataItem)];
    }
    case "batchSignDataItem": {
      const items = input.dataItems ?? [];
      if (items.length === 0) throw new Error(dappError("batchSignDataItem requires at least one data item."));
      return items.map((item) => prepareItem(owner, item));
    }
    default:
      throw new Error(dappError(`"${input.kind}" isn't a dApp signing request.`));
  }
}

/** A hashed item comes back without its data. The page has that and appends it. */
async function finishItem(payload: UnsignedPayload | undefined, signature: Uint8Array, owner: string): Promise<ArrayBuffer> {
  if (payload?.kind === "hashedDataItem") {
    const signed = await applySignature(payload, signature, owner);
    return toArrayBuffer(dataItemOf(signed));
  }
  // Matches Wander: aoconnect's createDataItemSigner expects the raw signed item as an ArrayBuffer.
  return toArrayBuffer(await finishDataItem(dataItemOf(payload), signature, owner));
}

export async function finishDappPayloads(
  bundlerUrl: string,
  owner: string,
  input: SigningRequestInput,
  payloads: UnsignedPayload[],
  signatures: Uint8Array[],
): Promise<unknown> {
  const [payload] = payloads;
  const [signature] = signatures;
  switch (input.kind) {
    case "sign":
      if (payload?.kind === "hashedTransaction") {
        return transactionOf(await applySignature(payload, signature!, owner)).transaction;
      }
      return finishSignTransaction(transactionOf(payload).transaction, signature!, owner);
    case "dispatch":
      return finishDispatch(requireGatewayUrl(input), input.bundlerUrl ?? bundlerUrl, payload!, signature!, owner);
    case "signDataItem":
      return finishItem(payload, signature!, owner);
    case "batchSignDataItem": {
      if (signatures.length !== payloads.length) {
        throw new Error(dappError(`Expected ${payloads.length} signatures, got ${signatures.length}.`));
      }
      const signed: ArrayBuffer[] = [];
      for (const [index, item] of payloads.entries()) signed.push(await finishItem(item, signatures[index]!, owner));
      return signed;
    }
    default:
      throw new Error(dappError(`"${input.kind}" isn't a dApp signing request.`));
  }
}
