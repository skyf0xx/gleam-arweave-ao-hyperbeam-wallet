import { estimateFee, prepareTransfer } from "../arweave/transfer";
import type { ArweaveTransactionJson } from "../arweave/transaction";
import type { Winston } from "../models/balance";
import type { Tag } from "../models/tag";
import { userErrorMessage } from "../models/user-errors";
import { withRequestTimeout } from "../models/http";
import { readCarrierHolding, readCarrierState } from "./names";
import { isArweaveId } from "../models/arweave-id";

/**
 * Pointing a Permaweb Name somewhere else is a `set` on its carrier: an
 * L1 transaction to the carrier with `action=set` and
 * `reference-value=<id>`. A `set` has no quantity tag, so the carrier
 * reads the transaction's own amount instead. Every `set` on chain
 * moves exactly 1 winston, and it stays at the carrier's own address.
 */
export const NAME_TARGET_WINSTON = "1";

export function nameTargetTags(target: string): Tag[] {
  return [
    { name: "action", value: "set" },
    { name: "reference-value", value: target },
  ];
}

export async function estimateNameTargetFee(gatewayUrl: string, carrier: string): Promise<Winston> {
  const { fee } = await estimateFee(gatewayUrl, carrier);
  return (BigInt(fee) + BigInt(NAME_TARGET_WINSTON)).toString();
}

export async function prepareNameTarget(
  gatewayUrl: string,
  ownerB64Url: string,
  carrier: string,
  target: string,
  fee: Winston,
): Promise<ArweaveTransactionJson> {
  if (!isArweaveId(carrier)) throw new Error(userErrorMessage("collectibleIdInvalid"));
  if (!isArweaveId(target)) throw new Error(userErrorMessage("nameTargetInvalid"));
  const reward = BigInt(fee) - BigInt(NAME_TARGET_WINSTON);
  if (reward < 0n) throw new Error(`A fee of ${fee} winston can't pay the ${NAME_TARGET_WINSTON} winston a set carries.`);
  return prepareTransfer(gatewayUrl, ownerB64Url, carrier, NAME_TARGET_WINSTON, reward.toString(), nameTargetTags(target));
}

// Strict match: exactly the two tags in order, no data, 1 winston.
// Anything else doesn't show as a name change.
export function readNameTarget(transaction: {
  target: string;
  quantity: string;
  data_size: string;
  tags: readonly Tag[];
}): { carrier: string; target: string } | null {
  const [action, value, ...rest] = transaction.tags;
  if (
    !isArweaveId(transaction.target) ||
    transaction.quantity !== NAME_TARGET_WINSTON ||
    transaction.data_size !== "0" ||
    rest.length > 0 ||
    action?.name !== "action" ||
    action.value !== "set" ||
    value?.name !== "reference-value" ||
    !isArweaveId(value.value)
  ) {
    return null;
  }
  return { carrier: transaction.target, target: value.value };
}

/**
 * A `set` that `readNameTarget` can't read cleanly. Tag names and the
 * action match in any case, as the scheduler reads them.
 */
export function isUnreadableNameTarget(transaction: Parameters<typeof readNameTarget>[0]): boolean {
  const has = (name: string, value?: string) =>
    transaction.tags.some((tag) => tag.name.toLowerCase() === name && (value === undefined || tag.value.toLowerCase() === value));
  return has("action", "set") && has("reference-value") && readNameTarget(transaction) === null;
}

// Reads the carrier live instead of from the cached gallery, which can
// be an hour old. A carrier ignores a `set` from anyone but its current holder.
export async function assertHoldsName(
  carrier: string,
  address: string,
  hosts: readonly string[],
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  let state: unknown;
  try {
    state = await readCarrierState(carrier, hosts, withRequestTimeout(fetchImpl));
  } catch (error) {
    throw new Error(userErrorMessage("nameStateUnavailable"), { cause: error });
  }
  const holding = readCarrierHolding(state, address);
  if (holding?.status !== "held") throw new Error(userErrorMessage("nameNotHeld"));
}
