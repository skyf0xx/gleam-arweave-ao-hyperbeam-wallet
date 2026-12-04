import type { DeviceSigningSummary } from "./approval";
import { isRecord } from "./guards";
import type { Tag } from "./tag";

/**
 * Airgap mode: the phone works as an offline signer. The setting stays on
 * the device and out of the vault backup. Keeping the phone offline is the
 * user's job; the mode turns off the wallet's own network features.
 */
export interface AirgapMode {
  enabled: boolean;
}

/** Turning the mode off takes the vault password, as an unlock does. */
export type AirgapModeChange = { enabled: true } | { enabled: false; password: string };

export function isAirgapMode(value: unknown): value is AirgapMode {
  return isRecord(value) && typeof value.enabled === "boolean";
}

/**
 * An `arweave-sign-request` QR as the phone read it. `data` is the
 * request's sign data as base64url: a transaction's JSON, an unsigned
 * ANS-104 item's bytes, or a message. Everything here is untrusted input
 * from the camera.
 */
export interface AirgapSignRequest {
  walletId: string;
  kind: "transaction" | "dataItem" | "message";
  data: string;
  /** The account the request names (`airgapFingerprint`), as 8 hex characters. */
  xfp: string;
  /** RSA-PSS salt length the request asks for, in bytes. */
  saltLength: number;
}

/** What the phone shows before it signs, read from the bytes it will sign. */
export interface AirgapSignReview {
  /** Names this request when it is signed or dropped. */
  id: string;
  summary: DeviceSigningSummary;
  /** Every tag the payload signs, decoded; none for a message. */
  tags: Tag[];
  /** A message that isn't safe to show as text, in hex, cut to a readable length. */
  messageHex?: string;
  /** The whole message, as text or as hex like its preview, when the preview is cut. */
  messageFull?: string;
  /** A data item's or transaction's data, as text when it is safe to show as text and hex otherwise, cut to a readable length. */
  dataPreview?: string;
  /** The whole data, in the same form as its preview, when the preview is cut. */
  dataFull?: string;
}

/** A sign request as scanned, before the runtime checks it. `requestId` is hex; the signature QR echoes it back. */
export type ScannedAirgapRequest = Omit<AirgapSignRequest, "walletId"> & { requestId: string | null };
