// Imports deep paths, not the `@gleam/core` barrel. The barrel would pull arweave-js and GraphQL into the keyring page.
import type { MessageHashAlgorithm, SessionKeyStorePort } from "@gleam/core";
import { base64ToBytes, bytesToBase64 } from "@gleam/core/src/vault/base64.ts";
import { KeyringLockedError, zeroize } from "@gleam/core/signer";
import {
  KEYRING_PORT_NAME,
  type KeyringReply,
  type KeyringRequest,
  type KeyringResponse,
  type KeyringResults,
} from "@gleam/messaging/src/keyring-protocol.ts";
import { createFileUrls, type FileUrls } from "./file-urls";


export interface KeyringDocumentPort {
  postMessage(message: KeyringResponse): void;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

export interface KeyringDocumentRuntime {
  connect(connectInfo: { name: string }): KeyringDocumentPort;
}

export interface ReconnectOptions {
  minDelayMs?: number;
  maxDelayMs?: number;
  schedule?: (run: () => void, delayMs: number) => void;
}

// Keeps one port to the background. A stopped worker drops it. Reconnecting wakes the worker.
// Posts reach every context that accepted the port. The key itself never leaves this document.
// One set of file URLs, so a revoke finds the URL its create made.
const documentFileUrls = createFileUrls();

export function keepKeyringConnected(
  runtime: KeyringDocumentRuntime,
  keyring: SessionKeyStorePort,
  { minDelayMs = 100, maxDelayMs = 2_000, schedule = (run, delayMs) => void setTimeout(run, delayMs) }: ReconnectOptions = {},
): void {
  let delayMs = minDelayMs;
  const open = () => {
    const port = runtime.connect({ name: KEYRING_PORT_NAME });
    port.onMessage.addListener((message) => {
      delayMs = minDelayMs;
      void serveKeyringEnvelope(keyring, message).then((response) => {
        if (response === null) return;
        try {
          port.postMessage(response);
        } catch {
        // The port dropped mid-request. The background has already failed it.
        }
      });
    });
    port.onDisconnect.addListener(() => {
      schedule(open, delayMs);
      delayMs = Math.min(delayMs * 2, maxDelayMs);
    });
  };
  open();
}

export async function serveKeyringEnvelope(
  keyring: SessionKeyStorePort,
  message: unknown,
  files: FileUrls = documentFileUrls,
): Promise<KeyringResponse | null> {
  if (message === null || typeof message !== "object") return null;
  const { id, request } = message as Record<string, unknown>;
  if (!Number.isSafeInteger(id)) return null;
  return { id: id as number, reply: await serveKeyringRequest(keyring, request, files) };
}

const HASHES: readonly MessageHashAlgorithm[] = ["SHA-256", "SHA-384", "SHA-512"];

export async function serveKeyringRequest(
  keyring: SessionKeyStorePort,
  message: unknown,
  files: FileUrls = documentFileUrls,
): Promise<KeyringReply> {
  const request = parseRequest(message);
  if (request === null) return { ok: false, error: "Malformed keyring request." };
  try {
    return { ok: true, result: await run(keyring, files, request) };
  } catch (error) {
    if (error instanceof KeyringLockedError) return { ok: false, error: error.message, locked: true };
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
// JS strings can't be wiped. Clearing these fields only drops this realm's references. The key lives in non-extractable CryptoKeys.
    if (request.op === "import") {
      for (const field of Object.keys(request.jwk)) delete (request.jwk as unknown as Record<string, unknown>)[field];
    }
    if (request.op === "importBackup") request.raw = "";
  }
}

async function run(
  keyring: SessionKeyStorePort,
  files: FileUrls,
  request: KeyringRequest,
): Promise<KeyringResults[KeyringRequest["op"]]> {
  switch (request.op) {
    case "import":
      await keyring.importKey(request.walletId, request.jwk);
      return null;
    case "sign": {
      const signature = await keyring.sign(
        request.walletId,
        { hash: request.hash, saltLength: request.saltLength },
        base64ToBytes(request.data),
      );
      return bytesToBase64(signature);
    }
    case "decrypt": {
      const label = request.label === undefined ? undefined : base64ToBytes(request.label);
      const plaintext = await keyring.decrypt(request.walletId, base64ToBytes(request.data), label);
      try {
        return bytesToBase64(plaintext);
      } finally {
        zeroize(plaintext);
      }
    }
    case "has":
      return keyring.has(request.walletIds);
    case "remove":
      await keyring.remove(request.walletId);
      return null;
    case "importBackup": {
      const raw = base64ToBytes(request.raw);
      try {
        await keyring.importBackupKey(raw);
        return null;
      } finally {
        zeroize(raw);
      }
    }
    case "sealBackup":
      return bytesToBase64(await keyring.sealBackup(base64ToBytes(request.data), request.backupId));
    case "openBackup":
      return bytesToBase64(await keyring.openBackup(base64ToBytes(request.data), request.backupId));
    case "removeBackup":
      await keyring.removeBackupKey();
      return null;
    case "fileUrl": {
      const bytes = base64ToBytes(request.data);
      try {
        return files.create(bytes, request.mimeType);
      } finally {
        zeroize(bytes);
      }
    }
    case "revokeFileUrl":
      files.revoke(request.url);
      return null;
    case "clear":
      await keyring.clear();
      return null;
  }
}

function parseRequest(message: unknown): KeyringRequest | null {
  if (message === null || typeof message !== "object") return null;
  const value = message as Record<string, unknown>;
  const walletId = typeof value.walletId === "string" && value.walletId !== "" ? value.walletId : null;
  switch (value.op) {
    case "import": {
      const jwk = value.jwk as Record<string, unknown> | null | undefined;
      if (walletId === null || jwk === null || typeof jwk !== "object") return null;
      if (typeof jwk.n !== "string" || typeof jwk.e !== "string" || typeof jwk.d !== "string") return null;
      return { op: "import", walletId, jwk: jwk as unknown as Extract<KeyringRequest, { op: "import" }>["jwk"] };
    }
    case "sign": {
      const { hash, saltLength, data } = value;
      if (walletId === null || typeof data !== "string") return null;
      if (!HASHES.includes(hash as MessageHashAlgorithm)) return null;
      if (!Number.isSafeInteger(saltLength) || (saltLength as number) < 0) return null;
      return { op: "sign", walletId, hash: hash as MessageHashAlgorithm, saltLength: saltLength as number, data };
    }
    case "decrypt": {
      const { data, label } = value;
      if (walletId === null || typeof data !== "string") return null;
      if (label !== undefined && typeof label !== "string") return null;
      return label === undefined ? { op: "decrypt", walletId, data } : { op: "decrypt", walletId, data, label };
    }
    case "has": {
      const { walletIds } = value;
      if (!Array.isArray(walletIds) || !walletIds.every((id) => typeof id === "string")) return null;
      return { op: "has", walletIds: walletIds as string[] };
    }
    case "remove":
      return walletId === null ? null : { op: "remove", walletId };
    case "importBackup":
      return typeof value.raw === "string" ? { op: "importBackup", raw: value.raw } : null;
    case "sealBackup":
    case "openBackup": {
      const { backupId, data } = value;
      if (typeof backupId !== "string" || typeof data !== "string") return null;
      return { op: value.op, backupId, data };
    }
    case "removeBackup":
      return { op: "removeBackup" };
    case "fileUrl": {
      const { mimeType, data } = value;
      if (typeof mimeType !== "string" || typeof data !== "string") return null;
      return { op: "fileUrl", mimeType, data };
    }
    case "revokeFileUrl":
      return typeof value.url === "string" ? { op: "revokeFileUrl", url: value.url } : null;
    case "clear":
      return { op: "clear" };
    default:
      return null;
  }
}
