import { ArweaveCryptoAccount, ArweaveSignature, ArweaveSignRequest, SignType } from "@keystonehq/bc-ur-registry-arweave";
import type { UR, UREncoder } from "@ngraveio/bc-ur";
import { base64UrlToBytes, bytesToBase64Url, type ScannedAirgapRequest } from "@gleam/core";
import { keystoneQrEncoder } from "./sign-request";

/*
 * The phone's side of the Keystone QR protocol, for Airgap mode: it reads
 * the `arweave-sign-request` a browser shows and answers with the QRs a
 * Keystone would. The browser's existing Keystone code reads both.
 */

export const AIRGAP_SIGN_REQUEST_UR_TYPE = "arweave-sign-request";

/** The QR is a complete UR but not a sign request this phone can read. */
export class UnsupportedAirgapRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedAirgapRequestError";
  }
}

const KINDS: Partial<Record<SignType, ScannedAirgapRequest["kind"]>> = {
  [SignType.Transaction]: "transaction",
  [SignType.DataItem]: "dataItem",
  [SignType.Message]: "message",
};

export function decodeAirgapSignRequest(ur: { type: string; cbor: Buffer }): ScannedAirgapRequest {
  if (ur.type !== AIRGAP_SIGN_REQUEST_UR_TYPE) {
    throw new UnsupportedAirgapRequestError(`Expected an "${AIRGAP_SIGN_REQUEST_UR_TYPE}" QR, got "${ur.type}".`);
  }
  let request: ArweaveSignRequest;
  try {
    request = ArweaveSignRequest.fromCBOR(ur.cbor);
  } catch {
    throw new UnsupportedAirgapRequestError("The sign request couldn't be decoded.");
  }
  const kind = KINDS[request.getSignType()];
  if (!kind) throw new UnsupportedAirgapRequestError(`Sign type ${request.getSignType()} isn't supported.`);
  const requestId = request.getRequestId();
  return {
    kind,
    data: bytesToBase64Url(request.getSignData()),
    xfp: request.getMasterFingerprint().toString("hex"),
    saltLength: request.getSaltLen(),
    requestId: requestId && requestId.length > 0 ? Buffer.from(requestId).toString("hex") : null,
  };
}

/** The `arweave-crypto-account` QR a browser pairs from, as a Keystone shows it. */
export function airgapAccountEncoder({ publicKey, xfp }: { publicKey: string; xfp: string }): UREncoder {
  const account = new ArweaveCryptoAccount(Buffer.from(xfp, "hex"), Buffer.from(base64UrlToBytes(publicKey)), "Gleam");
  return keystoneQrEncoder(account.toUR() as UR);
}

/** The `arweave-signature` QR that answers the request `requestId` named. */
export function airgapSignatureEncoder({ signature, requestId }: { signature: string; requestId: string | null }): UREncoder {
  const answer = new ArweaveSignature(
    Buffer.from(base64UrlToBytes(signature)),
    requestId === null ? undefined : Buffer.from(requestId, "hex"),
  );
  return keystoneQrEncoder(answer.toUR() as UR);
}
