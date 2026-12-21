import { browser, type Browser } from "wxt/browser";
import type { SessionKeyStorePort } from "@gleam/core";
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
      reasons: ["WORKERS"],
      justification:
        "Holds the unlocked wallet's signing keys in memory, as non-extractable WebCrypto keys, so they are never written to disk. It is closed when the wallet locks.",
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
