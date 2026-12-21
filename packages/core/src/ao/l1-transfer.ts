import { getBalance } from "../arweave/balance";
import { estimateFee, prepareTransfer } from "../arweave/transfer";
import type { ArweaveTransactionJson } from "../arweave/transaction";
import type { Winston } from "../models/balance";
import type { Tag } from "../models/tag";
import { userErrorMessage } from "../models/user-errors";
import { ARWEAVE_ID } from "../models/arweave-id";

// L1-scheduled tokens read their messages straight from Arweave. A
// transfer is a plain L1 transaction to the token process, with tags in
// the scheduler's lowercase names, not an item posted to the MU. The
// sender pays the network fee.
const ATOMIC = /^[1-9]\d*$/;

/**
 * The AR a transfer moves to a process that holds none. A node rejects
 * a transaction that would leave a new address with a zero balance and
 * no history. The quantity tag still carries the real transfer amount
 * through to the token, no matter what AR value the transaction itself moves.
 */
export const L1_ACTIVATION_WINSTON = "1";

async function activationValue(gatewayUrl: string, processId: string): Promise<Winston> {
  return (await getBalance(processId, gatewayUrl)) === "0" ? L1_ACTIVATION_WINSTON : "0";
}

export async function estimateL1TransferFee(gatewayUrl: string, processId: string): Promise<Winston> {
  const [{ fee }, value] = await Promise.all([estimateFee(gatewayUrl, processId), activationValue(gatewayUrl, processId)]);
  return (BigInt(fee) + BigInt(value)).toString();
}

export function l1TransferTags(recipient: string, quantity: string): Tag[] {
  return [
    { name: "action", value: "transfer" },
    { name: "recipient", value: recipient },
    { name: "quantity", value: quantity },
  ];
}

export async function prepareL1TokenTransfer(
  gatewayUrl: string,
  ownerB64Url: string,
  processId: string,
  recipient: string,
  quantity: string,
  fee: Winston,
): Promise<ArweaveTransactionJson> {
  if (!ARWEAVE_ID.test(processId)) {
    throw new Error(`Token process must be an Arweave id (43 base64url characters), got "${processId}".`);
  }
  if (!ARWEAVE_ID.test(recipient)) {
    throw new Error(userErrorMessage("recipientInvalid", { recipient }));
  }
  if (!ATOMIC.test(quantity)) {
    throw new Error(`Transfer quantity must be a positive whole number of the token's smallest unit, got "${quantity}".`);
  }
  const value = await activationValue(gatewayUrl, processId);
  const reward = BigInt(fee) - BigInt(value);
  if (reward < 0n) throw new Error(`A fee of ${fee} winston can't pay the ${value} winston a new process needs.`);
  return prepareTransfer(gatewayUrl, ownerB64Url, processId, value, reward.toString(), l1TransferTags(recipient, quantity));
}

/**
 * `unreadable` marks a transaction that looks like a transfer but has
 * no single clean reading. It should show as the plain transaction it
 * is, with a warning, instead of as a transfer of zero AR.
 */
export type L1TokenTransferReading =
  | { kind: "transfer"; processId: string; recipient: string; quantity: string; value: Winston }
  | { kind: "unreadable" };

/**
 * Null when it doesn't look like a token transfer at all. Tags are
 * matched case-insensitively and in any order, with other tags allowed,
 * matching how the scheduler reads them. A tag given twice is
 * unreadable, since the token could act on either copy. An `Assign-To`
 * tag also makes it unreadable: that hands the transaction to more than
 * one process, each running its own copy of the transfer.
 */
export function readL1TokenTransfer(transaction: {
  target: string;
  quantity: string;
  data_size: string;
  tags: readonly Tag[];
}): L1TokenTransferReading | null {
  if (!ARWEAVE_ID.test(transaction.target)) return null;
  const named = (name: string) => transaction.tags.filter((tag) => tag.name.toLowerCase() === name);
  const actions = named("action");
  if (!actions.some((tag) => tag.value.toLowerCase() === "transfer")) return null;
  const only = (name: string): string | null => {
    const matches = named(name);
    return matches.length === 1 ? matches[0]!.value : null;
  };
  const recipient = only("recipient");
  const quantity = only("quantity");
  const value = transaction.quantity || "0";
  if (
    actions.length !== 1 ||
    named("assign-to").length > 0 ||
    (value !== "0" && value !== L1_ACTIVATION_WINSTON) ||
    transaction.data_size !== "0" ||
    recipient === null ||
    !ARWEAVE_ID.test(recipient) ||
    quantity === null ||
    !ATOMIC.test(quantity)
  ) {
    return { kind: "unreadable" };
  }
  return { kind: "transfer", processId: transaction.target, recipient, quantity, value };
}
