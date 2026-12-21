import {
  base64ToBytes,
  bytesToBase64,
  singleFlight,
  type JWKInterface,
  type RsaPssSignParams,
  type SessionKeyStorePort,
} from "@gleam/core";
import { KeyringLockedError } from "@gleam/core/signer";
import {
  KEYRING_PORT_NAME,
  type KeyringEnvelope,
  type KeyringReply,
  type KeyringRequest,
  type KeyringResults,
} from "@gleam/messaging/src/keyring-protocol.ts";
import type { MessageSenderLike } from "../sender";

type Bytes = Uint8Array<ArrayBuffer>;

export interface KeyringPortSender extends MessageSenderLike {
  id?: string;
  documentId?: string;
}

export interface KeyringBackgroundPort {
  name: string;
  sender?: KeyringPortSender;
  postMessage(message: KeyringEnvelope): void;
  disconnect(): void;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

export interface OffscreenHost {
  hasDocument(): Promise<boolean>;
  createDocument(): Promise<void>;
  closeDocument(): Promise<void>;
  isKeyringSender(sender: KeyringPortSender | undefined): Promise<boolean>;
}

export interface KeyringIdentity {
  extensionId: string;
  keyringUrl: string;
}

// Chrome sets the sender, and a page cannot forge it. A reported `documentId` must match the live offscreen document.
export function isKeyringSender(
  sender: KeyringPortSender | undefined,
  identity: KeyringIdentity,
  offscreenDocumentIds: readonly string[],
): boolean {
  if (sender === undefined || sender.id !== identity.extensionId || sender.tab !== undefined) return false;
  if (sender.url !== identity.keyringUrl) return false;
  return sender.documentId === undefined || offscreenDocumentIds.includes(sender.documentId);
}

interface Pending {
  port: KeyringBackgroundPort;
  resolve(result: unknown): void;
  reject(error: unknown): void;
  timer: ReturnType<typeof setTimeout>;
}

const REQUEST_TIMEOUT_MS = 15_000;
const CONNECT_TIMEOUT_MS = 5_000;

// Keys live in the keyring offscreen document. The JWK crosses once, in `importKey`.
// The keyring connects to the background. A port the background opened would reach every extension page.
// Only `importKey`, `importBackupKey` and `fileUrl` create the document. Other calls treat a missing one as no keys. Vanished keys read as locked.
export class OffscreenKeyring implements SessionKeyStorePort {
  private readonly createOnce = singleFlight(() =>
    this.host.createDocument().catch(async (error: unknown) => {
      if (!(await this.host.hasDocument())) throw error;
    }),
  );
  private port: KeyringBackgroundPort | null = null;
  /** True while the document is open only to serve file URLs, e.g. a keyfile saved while locked. */
  private openForFilesOnly = false;
  private liveFileUrls = 0;
  private portWaiters: Array<(port: KeyringBackgroundPort) => void> = [];
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;

  constructor(
    private readonly host: OffscreenHost,
    private readonly timeouts = { requestMs: REQUEST_TIMEOUT_MS, connectMs: CONNECT_TIMEOUT_MS },
  ) {}

  async accept(port: KeyringBackgroundPort): Promise<void> {
    if (port.name !== KEYRING_PORT_NAME) return;
    let trusted = false;
    try {
      trusted = await this.host.isKeyringSender(port.sender);
    } catch {
    // A throw leaves the sender untrusted.
    }
    if (!trusted) {
      port.disconnect();
      return;
    }
    this.attach(port);
  }

  async importKey(walletId: string, jwk: JWKInterface): Promise<void> {
    this.openForFilesOnly = false;
    await this.ensureDocument();
    await this.request({ op: "import", walletId, jwk });
  }

  async sign(walletId: string, { hash, saltLength }: RsaPssSignParams, data: Bytes): Promise<Bytes> {
    if (!(await this.host.hasDocument())) throw new KeyringLockedError();
    const signature = await this.request({ op: "sign", walletId, hash, saltLength, data: bytesToBase64(data) });
    return base64ToBytes(signature);
  }

  async decrypt(walletId: string, ciphertext: Bytes, label?: Bytes): Promise<Bytes> {
    if (!(await this.host.hasDocument())) throw new KeyringLockedError();
    const request: KeyringRequest = { op: "decrypt", walletId, data: bytesToBase64(ciphertext) };
    if (label !== undefined) request.label = bytesToBase64(label);
    return base64ToBytes(await this.request(request));
  }

  async has(walletIds: readonly string[]): Promise<string[]> {
    if (walletIds.length === 0 || !(await this.host.hasDocument())) return [];
    return this.request({ op: "has", walletIds: [...walletIds] });
  }

  async remove(walletId: string): Promise<void> {
    if (!(await this.host.hasDocument())) return;
    await this.request({ op: "remove", walletId });
  }

  async importBackupKey(raw: Bytes): Promise<void> {
    this.openForFilesOnly = false;
    await this.ensureDocument();
    await this.request({ op: "importBackup", raw: bytesToBase64(raw) });
  }

  async sealBackup(plaintext: Bytes, backupId: string): Promise<Bytes> {
    if (!(await this.host.hasDocument())) throw new KeyringLockedError();
    return base64ToBytes(await this.request({ op: "sealBackup", backupId, data: bytesToBase64(plaintext) }));
  }

  async openBackup(sealed: Bytes, backupId: string): Promise<Bytes> {
    if (!(await this.host.hasDocument())) throw new KeyringLockedError();
    return base64ToBytes(await this.request({ op: "openBackup", backupId, data: bytesToBase64(sealed) }));
  }

  async removeBackupKey(): Promise<void> {
    if (!(await this.host.hasDocument())) return;
    await this.request({ op: "removeBackup" });
  }

  // A document opened here holds no keys, so it closes once its last URL is revoked.
  async fileUrl(bytes: Uint8Array, mimeType: string): Promise<string> {
    if (!(await this.host.hasDocument())) this.openForFilesOnly = true;
    await this.ensureDocument();
    this.liveFileUrls += 1;
    try {
      return await this.request({ op: "fileUrl", mimeType, data: bytesToBase64(bytes) });
    } catch (error) {
      await this.releaseFileUrl();
      throw error;
    }
  }

  // A closed document has already dropped every URL it served.
  async revokeFileUrl(url: string): Promise<void> {
    try {
      if (await this.host.hasDocument()) await this.request({ op: "revokeFileUrl", url });
    } finally {
      await this.releaseFileUrl();
    }
  }

  async clear(): Promise<void> {
    if (!(await this.host.hasDocument())) return;
    try {
      await this.request({ op: "clear" });
    } finally {
      await this.closeDocument();
    }
  }

  private async releaseFileUrl(): Promise<void> {
    this.liveFileUrls = Math.max(0, this.liveFileUrls - 1);
    if (this.liveFileUrls > 0 || !this.openForFilesOnly) return;
    if (await this.host.hasDocument()) await this.closeDocument();
  }

  private async closeDocument(): Promise<void> {
    this.openForFilesOnly = false;
    this.liveFileUrls = 0;
    await this.host.closeDocument().catch(async (error: unknown) => {
      if (await this.host.hasDocument()) throw error;
    });
  }

  private attach(port: KeyringBackgroundPort): void {
    // A second connection can arrive before the old port's disconnect, after the document is recreated.
    if (this.port !== null && this.port !== port) {
      const old = this.port;
      this.drop(old);
      try {
        old.disconnect();
      } catch {
      // Already gone.
      }
    }
    this.port = port;
    port.onMessage.addListener((message) => this.settle(port, message));
    port.onDisconnect.addListener(() => this.drop(port));
    const waiters = this.portWaiters;
    this.portWaiters = [];
    waiters.forEach((resolve) => resolve(port));
  }

  private drop(port: KeyringBackgroundPort): void {
    if (this.port === port) this.port = null;
    for (const [id, entry] of this.pending) {
      if (entry.port !== port) continue;
      this.pending.delete(id);
      clearTimeout(entry.timer);
      entry.reject(new KeyringLockedError());
    }
  }

  private settle(port: KeyringBackgroundPort, message: unknown): void {
    if (message === null || typeof message !== "object") return;
    const { id, reply } = message as { id?: unknown; reply?: KeyringReply };
    if (typeof id !== "number" || reply === null || typeof reply !== "object") return;
    const entry = this.pending.get(id);
    if (!entry || entry.port !== port) return;
    this.pending.delete(id);
    clearTimeout(entry.timer);
    if (reply.ok) entry.resolve(reply.result);
    else entry.reject(reply.locked ? new KeyringLockedError() : new Error(reply.error));
  }

  private waitForPort(): Promise<KeyringBackgroundPort> {
    if (this.port) return Promise.resolve(this.port);
    return new Promise((resolve, reject) => {
      const waiter = (port: KeyringBackgroundPort) => {
        clearTimeout(timer);
        resolve(port);
      };
      const timer = setTimeout(() => {
        this.portWaiters = this.portWaiters.filter((candidate) => candidate !== waiter);
        reject(new Error("Gleam's keyring didn't connect. Lock and unlock Gleam, then try again."));
      }, this.timeouts.connectMs);
      this.portWaiters.push(waiter);
    });
  }

  private async ensureDocument(): Promise<void> {
    if (await this.host.hasDocument()) return;
    // Chrome allows one offscreen document and rejects a second create. A rejected create is fine if the document already exists.
    await this.createOnce();
  }

  private async request<R extends KeyringRequest>(request: R): Promise<KeyringResults[R["op"]]> {
    const port = await this.waitForPort();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Gleam's keyring didn't answer. Lock and unlock Gleam, then try again."));
      }, this.timeouts.requestMs);
      this.pending.set(id, { port, resolve: resolve as (result: unknown) => void, reject, timer });
      try {
        port.postMessage({ id, request });
      } catch {
        this.drop(port);
      }
    });
  }
}
