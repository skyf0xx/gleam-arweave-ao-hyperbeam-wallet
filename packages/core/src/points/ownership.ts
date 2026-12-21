import { sha256 } from "../models/bytes";
import { verifyTransactionSignature, type ArweaveTransactionJson } from "../arweave/transaction";
import { addressFromOwner } from "../keys/address";
import { base64UrlToBytes, bytesToBase64Url } from "../vault/base64";
import { verifyMessage } from "../vault/message-signing";

/**
 * How a wallet proves it owns its address to the points API. A keyfile
 * signs the points message directly. A hardware wallet can't sign
 * plain messages, so it signs an Arweave transaction with the message in a tag instead.
 */
export type PointsProofKind = "message" | "transaction";

export const POINTS_PROOF_TAG = "Gleam-Points";

/**
 * Matches the proof tag name case-insensitively and ignoring
 * surrounding whitespace. A near-miss spelling is refused, not signed.
 */
export function hasPointsProofTag(tags: ReadonlyArray<{ name: string }>): boolean {
  const proofTag = POINTS_PROOF_TAG.toLowerCase();
  return tags.some((tag) => tag.name.trim().toLowerCase() === proofTag);
}

const encoder = new TextEncoder();

/**
 * The transaction a hardware wallet signs to prove ownership. Both
 * sides build it from just the message and owner, so only the
 * signature needs to travel between them. It can never actually be
 * mined: it moves 0 AR, pays no fee, and its anchor is a hash of the
 * message instead of a real recent block or transaction.
 *
 * It targets the wallet's own address because the Ledger Arweave app
 * refuses a transaction with no target. It can't render that screen,
 * and fails with "Unexpected buffer end".
 */
export async function buildOwnershipTransaction(ownerB64Url: string, message: string): Promise<ArweaveTransactionJson> {
  return { ...(await legacyOwnershipTransaction(ownerB64Url, message)), target: await addressFromOwner(ownerB64Url) };
}

/** The target-less form from v1.27.0. Keystone wallets on that release still sign it. */
async function legacyOwnershipTransaction(ownerB64Url: string, message: string): Promise<ArweaveTransactionJson> {
  const anchor = await sha256(encoder.encode(`gleam-points:anchor:${message}`));
  return {
    format: 2,
    id: "",
    last_tx: bytesToBase64Url(anchor),
    owner: ownerB64Url,
    tags: [{ name: bytesToBase64Url(encoder.encode(POINTS_PROOF_TAG)), value: bytesToBase64Url(encoder.encode(message)) }],
    target: "",
    quantity: "0",
    data: "",
    data_size: "0",
    data_root: "",
    reward: "0",
    signature: "",
  };
}

export async function verifyPointsProof(
  kind: PointsProofKind,
  ownerB64Url: string,
  message: string,
  signatureB64Url: string,
): Promise<boolean> {
  try {
    const signature = base64UrlToBytes(signatureB64Url);
    if (kind === "transaction") {
      for (const build of [buildOwnershipTransaction, legacyOwnershipTransaction]) {
        if (await verifyTransactionSignature(await build(ownerB64Url, message), signature, ownerB64Url)) return true;
      }
      return false;
    }
    return await verifyMessage(ownerB64Url, encoder.encode(message).buffer as ArrayBuffer, signature.buffer as ArrayBuffer);
  } catch {
    // An unusable owner key or a signature that isn't valid base64url just fails verification.
    return false;
  }
}
