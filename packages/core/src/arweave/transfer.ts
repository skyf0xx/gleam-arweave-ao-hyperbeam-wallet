import { clientForGateway } from "./client";
import {
  applyTransactionSignature,
  buildUnsignedTransaction,
  broadcastTransaction,
  type ArweaveTransactionJson,
} from "./transaction";
import type { Winston } from "../models/balance";
import type { Tag } from "../models/tag";
import { userErrorMessage } from "../models/user-errors";
import { isArweaveId } from "../models/arweave-id";
import { isSuccessStatus } from "../models/http";

/**
 * Builds an AR transfer from the owner's public key, then posts it
 * once signed. Keyfile and hardware wallets sign in between, after the
 * caller has checked the built transaction against what was approved.
 * Nothing here holds a key.
 *
 * There's no way to inject a custom fetch here, unlike elsewhere in
 * this package. arweave-js always calls the global fetch directly, so
 * tests mock `globalThis.fetch` instead.
 */
export interface FeeQuote {
  fee: Winston;
}

/**
 * The recipient is optional, but leaving it out underquotes the fee.
 * The gateway adds a new-wallet fee once it knows the target and finds
 * it isn't in the wallet list yet, so a quote without a recipient can
 * come in lower than the real fee.
 *
 * `byteSize` defaults to 0, for a plain AR transfer with no data. A
 * caller quoting a data transaction, such as a dApp's sign request
 * with no fee of its own, must pass the real payload size.
 * arweave-js prices a transaction by its actual data size when it
 * signs, so a 0-byte quote for a non-empty payload underquotes the real fee.
 */
export async function estimateFee(gatewayUrl: string, recipient?: string, byteSize = 0): Promise<FeeQuote> {
  const client = clientForGateway(gatewayUrl);
  const fee = await client.transactions.getPrice(byteSize, recipient);
  return { fee };
}

export interface SubmittedTransfer {
  txId: string;
}

/**
 * Builds the unsigned, data-less transaction to a recipient that the
 * owner will sign: a plain AR transfer, or with tags, a message to a
 * process that reads L1, such as a collectible send. The reward is the
 * fee the user already approved, never a fresh quote. The gateway only
 * supplies the anchor here, so it can't raise the fee after the user has seen it.
 */
export async function prepareTransfer(
  gatewayUrl: string,
  ownerB64Url: string,
  recipient: string,
  amount: Winston,
  reward: Winston,
  tags: Tag[] = [],
): Promise<ArweaveTransactionJson> {
  // arweave-js decodes the target with strict base64 and would
  // otherwise throw a bare, unhelpful error.
  if (!isArweaveId(recipient)) {
    throw new Error(userErrorMessage("transferRecipientInvalid", { recipient }));
  }
  // The quantity gets signed as-is, and the network only accepts a
  // whole number of winston. A decimal, exponent or sign would build a
  // transaction that can never be mined. The UI already checks this,
  // but every caller, hardware wallets included, passes through here too.
  if (!/^\d+$/.test(amount)) {
    throw new Error(`A transfer amount must be a whole number of Winston, got "${amount}".`);
  }
  return buildUnsignedTransaction(gatewayUrl, ownerB64Url, { target: recipient, quantity: amount, reward }, tags);
}

export async function finishTransfer(
  gatewayUrl: string,
  unsigned: ArweaveTransactionJson,
  signature: Uint8Array,
  expectedOwner: string,
): Promise<SubmittedTransfer> {
  const { id, transaction } = await applyTransactionSignature(unsigned, signature, expectedOwner);
  const response = await broadcastTransaction(gatewayUrl, transaction);
  if (!isSuccessStatus(response.status)) {
    throw new Error(
      userErrorMessage("transferSubmitFailed", { gateway: gatewayUrl, status: response.status, statusText: response.statusText }),
    );
  }
  return { txId: id };
}
