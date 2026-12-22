import { browser, type Browser } from "wxt/browser";
import type { SessionKeyStorePort } from "@gleam/core";
import type { FileUrlSource } from "./downloads";
import {
  isKeyringSender,
  OffscreenKeyring,
  type KeyringBackgroundPort,
  type OffscreenHost,
} from "./offscreen-keyring";

const KEYRING_PATH = "/keyring.html";

async function offscreenDocumentIds(): Promise<string[]> {
  const contexts = await browser.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [browser.runtime.getURL(KEYRING_PATH)],
  });
  return contexts.flatMap((context) => (context.documentId ? [context.documentId] : []));
}

const chromeOffscreenHost: OffscreenHost = {
  async hasDocument() {
    const contexts = await browser.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [browser.runtime.getURL(KEYRING_PATH)],
    });
    return contexts.length > 0;
  },
  createDocument() {
    return browser.offscreen.createDocument({
      url: KEYRING_PATH,
      // No reason covers holding keys in memory. WORKERS is the closest. BLOBS covers the keyfile's save URL.
      reasons: ["WORKERS", "BLOBS"],
      justification:
        "Holds the unlocked wallet's signing keys in memory, as non-extractable WebCrypto keys, so they are never written to disk, and serves an exported keyfile to the download as a blob URL. It is closed when the wallet locks.",
    });
  },
  closeDocument() {
    return browser.offscreen.closeDocument();
  },
  async isKeyringSender(sender) {
    const identity = { extensionId: browser.runtime.id, keyringUrl: browser.runtime.getURL(KEYRING_PATH) };
    return isKeyringSender(sender, identity, await offscreenDocumentIds());
  },
};

const keyring = new OffscreenKeyring(chromeOffscreenHost);

// Call this from the background's top-level main function. The reconnect that wakes the worker then finds the listener.
export function listenForKeyringConnections(): void {
  browser.runtime.onConnect.addListener((port: Browser.runtime.Port) => {
    void keyring.accept(port as unknown as KeyringBackgroundPort);
  });
}

export const sessionKeyStore: SessionKeyStorePort = keyring;

/** `blob:` URLs for the downloads adapter, served by the same document. */
export const keyringFileUrls: FileUrlSource = {
  create: (bytes, mimeType) => keyring.fileUrl(bytes, mimeType),
  revoke: (url) => keyring.revokeFileUrl(url),
};
