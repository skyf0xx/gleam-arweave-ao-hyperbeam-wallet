import { applyDataItemSignature, buildUnsignedDataItem } from "../arweave/data-item";
import { userErrorMessage } from "../models/user-errors";
import { isArweaveId } from "../models/arweave-id";
import { readTextCapped, withRequestTimeout } from "../models/http";

export { createSignedDataItem } from "../arweave/data-item";

/**
 * An AO `Transfer` is a signed ANS-104 data item posted to the legacynet
 * Messenger Unit. The MU/CU routing here is independent of
 * `NetworkSettings.activePeerUrl`, which selects a HyperBEAM peer for
 * `ao/balance.ts`'s `~process@1.0` reads, an unrelated piece of
 * infrastructure.
 *
 * Tags follow the `ao.TN.1` message protocol
 * (`Data-Protocol`/`Variant`/`Type`/`Action`/`Recipient`/`Quantity`,
 * capitalized) that AO token processes' `Transfer` handler matches on.
 *
 * The data item is built and signed by `arweave/data-item.ts` with plain
 * `Uint8Array`s and WebCrypto rather than through `@permaweb/aoconnect`: aoconnect's
 * browser build re-verifies every signed item through its bundled
 * arbundles `ArweaveSigner.verify`, which hands the owner's raw bytes to
 * `crypto.subtle.importKey("jwk", { n: <Uint8Array> })` instead of a
 * base64url string, so Chrome rejects every signature. Owning the
 * ANS-104 encoding also keeps Node polyfills (`Buffer`, `crypto`) out of
 * this path.
 */
export const AO_LEGACY_MU_URL = "https://mu.ao-testnet.xyz";

export interface SubmittedAoTransfer {
  /** The data item id — base64url SHA-256 of its signature — once the Messenger Unit accepts it. */
  messageId: string;
}

/**
 * AO token transfers have no `arweave/transfer.ts`-style fee quote to
 * estimate: the token process (not the sender) bears its own compute
 * cost, and nothing in AO's message protocol quotes a sender-side fee
 * before posting. Callers should carry `TransferDraft.fee` as `null` for
 * every AO transfer, matching its `Winston | null` shape, rather than a
 * fabricated `0`.
 */
export const AO_TRANSFER_HAS_NO_FEE = true;

type Bytes = Uint8Array<ArrayBuffer>;

// Long enough that an MU which is slow but working accepts the item before
// the wallet gives up: a send reported failed after the MU took it would
// invite a second one.
const MU_TIMEOUT_MS = 60_000;
// The MU's error body goes into a message the user reads.
const MU_ERROR_READ_BYTES = 4096;
const MU_ERROR_DETAIL_CHARS = 200;

const encoder = new TextEncoder();

/** A `prepareTransfer` item's body. */
export const AO_TRANSFER_BODY = " ";

/** The unsigned `Transfer` data item `ownerB64Url` will sign. */
export function prepareTransfer(ownerB64Url: string, processId: string, recipient: string, amount: string): Bytes {
  if (!isArweaveId(processId)) {
    throw new Error(`AO message target must be a 32-byte Arweave id (43 base64url characters), got "${processId}".`);
  }
  // Both of these go into the signed item as plain tags, and the token
  // process reads them from there: a recipient that isn't an address and a
  // quantity that isn't a whole number build a message that either bounces
  // or credits the wrong amount.
  if (!isArweaveId(recipient)) {
    throw new Error(`AO message recipient must be a 32-byte Arweave id (43 base64url characters), got "${recipient}".`);
  }
  // The same pattern the dApp path parses with: a leading zero would fail
  // the signing check's read-back, and a zero transfer moves nothing.
  if (!/^[1-9]\d*$/.test(amount)) {
    throw new Error(`AO message quantity must be a positive whole number in the token's smallest unit, got "${amount}".`);
  }
  return buildUnsignedDataItem(ownerB64Url, {
    // A tag-only message still carries a non-empty body, as other AO
    // wallets send it, rather than relying on the MU accepting empty data.
    data: encoder.encode(AO_TRANSFER_BODY),
    target: processId,
    tags: aoTransferTags(recipient, amount),
  });
}

/** The tags of a `prepareTransfer` item, in order. */
export function aoTransferTags(recipient: string, amount: string): Array<{ name: string; value: string }> {
  return [
    { name: "Data-Protocol", value: "ao" },
    { name: "Variant", value: "ao.TN.1" },
    { name: "Type", value: "Message" },
    { name: "Action", value: "Transfer" },
    { name: "Recipient", value: recipient },
    { name: "Quantity", value: amount },
    { name: "Content-Type", value: "text/plain" },
  ];
}

/**
 * Applies `expectedOwner`'s signature to a `prepareTransfer` item and posts
 * it to the legacynet Messenger Unit. "Submitted" means the MU accepted and
 * scheduled the signed item, not that the token process has run its
 * `Transfer` handler or that the recipient's balance has changed, so an
 * activity entry written from this result stays pending.
 */
export async function finishTransfer(
  unsigned: Uint8Array,
  signature: Uint8Array,
  expectedOwner: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SubmittedAoTransfer> {
  const { id, raw } = await applyDataItemSignature(unsigned, signature, expectedOwner);
  let response: Response;
  try {
    response = await withRequestTimeout(fetchImpl, MU_TIMEOUT_MS)(AO_LEGACY_MU_URL, {
      method: "POST",
      headers: { "content-type": "application/octet-stream", accept: "application/json" },
      body: raw,
    });
  } catch (error) {
    // The MU may have accepted the item before the timeout fired.
    if ((error as { name?: unknown } | null)?.name === "TimeoutError") throw new Error(userErrorMessage("aoSubmitTimedOut"));
    throw error;
  }
  if (!response.ok) {
    const body = await readTextCapped(response, MU_ERROR_READ_BYTES).catch(() => null);
    const detail = (body ?? "").trim().slice(0, MU_ERROR_DETAIL_CHARS);
    throw new Error(
      detail
        ? userErrorMessage("aoSubmitFailedDetail", { url: AO_LEGACY_MU_URL, status: response.status, detail })
        : userErrorMessage("aoSubmitFailed", { url: AO_LEGACY_MU_URL, status: response.status }),
    );
  }

  return { messageId: id };
}
