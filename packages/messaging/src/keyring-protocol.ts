import type { JWKInterface, MessageHashAlgorithm } from "@gleam/core";

/**
 * Not part of `ProtocolMap`. Those messages go out with
 * `runtime.sendMessage`, which every open extension page receives. The
 * keyring instead opens one long-lived `runtime.connect` port to the
 * background, which accepts it only from the keyring document. The JWK
 * in an `import` reaches only the keyring. Chrome serializes port
 * messages as JSON, so bytes travel as base64.
 */
export const KEYRING_PORT_NAME = "gleam:keyring";

export type KeyringRequest =
  | { op: "import"; walletId: string; jwk: JWKInterface }
  | { op: "sign"; walletId: string; hash: MessageHashAlgorithm; saltLength: number; data: string }
  | { op: "decrypt"; walletId: string; data: string; label?: string }
  | { op: "has"; walletIds: string[] }
  | { op: "remove"; walletId: string }
  | { op: "importBackup"; raw: string }
  | { op: "sealBackup"; backupId: string; data: string }
  | { op: "openBackup"; backupId: string; data: string }
  | { op: "removeBackup" }
  /** `data` is the file's base64 bytes. */
  | { op: "fileUrl"; mimeType: string; data: string }
  | { op: "revokeFileUrl"; url: string }
  | { op: "clear" };

export interface KeyringResults {
  import: null;
  sign: string;
  decrypt: string;
  has: string[];
  remove: null;
  importBackup: null;
  sealBackup: string;
  openBackup: string;
  removeBackup: null;
  /** A `blob:` URL for the file, served by the keyring document. */
  fileUrl: string;
  revokeFileUrl: null;
  clear: null;
}

export type KeyringReply<Op extends KeyringRequest["op"] = KeyringRequest["op"]> =
  | { ok: true; result: KeyringResults[Op] }
  | { ok: false; error: string; locked?: true };

export interface KeyringEnvelope {
  id: number;
  request: KeyringRequest;
}

export interface KeyringResponse {
  id: number;
  reply: KeyringReply;
}
