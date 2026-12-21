import { applyDataItemSignature, buildUnsignedDataItem } from "../arweave/data-item";
import { userErrorMessage } from "../models/user-errors";
import { isArweaveId } from "../models/arweave-id";

export { createSignedDataItem } from "../arweave/data-item";

/**
 * An AO transfer is a signed data item posted to the legacy Messenger
 * Unit. This routing is separate from the peer setting used for
 * HyperBEAM balance reads: they're unrelated pieces of infrastructure.
 *
 * Tags follow the legacy message protocol (data protocol, variant,
 * type, action, recipient, quantity, all capitalized) that AO token
 * processes match their transfer handler on.
 *
 * The data item is built and signed with plain byte arrays and
 * WebCrypto, not through the `aoconnect` library. Its browser build
 * re-verifies every signed item in a way that hands Chrome's crypto
 * API raw bytes instead of a base64 string, which makes Chrome reject
 * every signature. Building the item by hand also avoids pulling in
 * Node-only polyfills.
 */
export const AO_LEGACY_MU_URL = "https://mu.ao-testnet.xyz";

export interface SubmittedAoTransfer {
  messageId: string;
}

/**
 * AO token transfers have no fee to quote up front, unlike an L1
 * transfer. The token process, not the sender, pays its own compute
 * cost, and nothing in the message protocol quotes a fee before
 * posting. Callers should carry the transfer's fee as null, not a
 * made-up zero.
 */
export const AO_TRANSFER_HAS_NO_FEE = true;

type Bytes = Uint8Array<ArrayBuffer>;

const encoder = new TextEncoder();

export function prepareTransfer(ownerB64Url: string, processId: string, recipient: string, amount: string): Bytes {
  if (!isArweaveId(processId)) {
    throw new Error(`AO message target must be a 32-byte Arweave id (43 base64url characters), got "${processId}".`);
  }
  // Both go into the signed item as plain tags, which is where the
  // token process reads them from. A bad recipient or quantity here
  // would build a message that bounces or credits the wrong amount.
  if (!isArweaveId(recipient)) {
    throw new Error(`AO message recipient must be a 32-byte Arweave id (43 base64url characters), got "${recipient}".`);
  }
  if (!/^\d+$/.test(amount)) {
    throw new Error(`AO message quantity must be a whole number in the token's smallest unit, got "${amount}".`);
  }
  return buildUnsignedDataItem(ownerB64Url, {
    // A tag-only message still carries a non-empty body, matching how
    // other AO wallets send it, instead of relying on the MU to accept empty data.
    data: encoder.encode(" "),
    target: processId,
    tags: [
      { name: "Data-Protocol", value: "ao" },
      { name: "Variant", value: "ao.TN.1" },
      { name: "Type", value: "Message" },
      { name: "Action", value: "Transfer" },
      { name: "Recipient", value: recipient },
      { name: "Quantity", value: amount },
      { name: "Content-Type", value: "text/plain" },
    ],
  });
}

/**
 * Applies the owner's signature to a prepared transfer and posts it to
 * the legacy Messenger Unit. "Submitted" only means the MU accepted and
 * scheduled it. The token process hasn't necessarily run its transfer
 * handler yet, and the recipient's balance may not have changed. An
 * activity entry from this result should stay pending.
 */
export async function finishTransfer(
  unsigned: Uint8Array,
  signature: Uint8Array,
  expectedOwner: string,
): Promise<SubmittedAoTransfer> {
  const { id, raw } = await applyDataItemSignature(unsigned, signature, expectedOwner);
  const response = await fetch(AO_LEGACY_MU_URL, {
    method: "POST",
    headers: { "content-type": "application/octet-stream", accept: "application/json" },
    body: raw,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      detail
        ? userErrorMessage("aoSubmitFailedDetail", { url: AO_LEGACY_MU_URL, status: response.status, detail })
        : userErrorMessage("aoSubmitFailed", { url: AO_LEGACY_MU_URL, status: response.status }),
    );
  }

  return { messageId: id };
}
