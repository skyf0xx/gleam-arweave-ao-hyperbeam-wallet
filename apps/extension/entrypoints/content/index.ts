import { defineContentScript } from "wxt/utils/define-content-script";
import { injectScript } from "wxt/utils/inject-script";
import {
  createOtherWalletDedup,
  EVENT,
  handlePageRequest,
  OTHER_WALLET,
  REQUEST,
  SITE_MODE,
  SITE_MODE_REQUEST,
  PROVIDER_SURFACE_METHODS,
  type PageEventEnvelope,
  type PageMessageEnvelope,
  type PageOtherWalletEnvelope,
  type PageRequestEnvelope,
  type PageSiteModeEnvelope,
} from "@gleam/messaging/src/page-protocol.ts";
import { messenger } from "@/src/adapters/runtime";

// Relays page requests to the background as `providerCall`. This is the only path from a page to the background.

function isPageRequestEnvelope(value: unknown): value is PageRequestEnvelope {
  return (
    value !== null &&
    typeof value === "object" &&
    (value as PageMessageEnvelope).type === REQUEST &&
    typeof (value as PageRequestEnvelope).id === "string" &&
    PROVIDER_SURFACE_METHODS.includes((value as PageRequestEnvelope).method)
  );
}

function isOtherWalletEnvelope(value: unknown): value is PageOtherWalletEnvelope {
  return (
    value !== null &&
    typeof value === "object" &&
    (value as PageMessageEnvelope).type === OTHER_WALLET &&
    typeof (value as PageOtherWalletEnvelope).walletName === "string" &&
    typeof (value as PageOtherWalletEnvelope).used === "boolean" &&
    ((value as PageOtherWalletEnvelope).permissions === undefined ||
      isStringArray((value as PageOtherWalletEnvelope).permissions))
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function relay(envelope: PageRequestEnvelope): Promise<void> {
  return handlePageRequest(
    envelope,
    (method, params) => messenger.sendMessage("providerCall", { method, params }),
    (response) => window.postMessage(response, location.origin),
  );
}

export function postProviderEvent(event: string, data: unknown): void {
  const envelope: PageEventEnvelope = { type: EVENT, event, data };
  window.postMessage(envelope, location.origin);
}

function postSiteMode(useGleam: boolean): void {
  const envelope: PageSiteModeEnvelope = { type: SITE_MODE, useGleam };
  window.postMessage(envelope, location.origin);
}

export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  runAt: "document_start",
  allFrames: false,
  async main() {
    let modeAsked = false;
    const relayed = createOtherWalletDedup();

    // Listen before `injectScript`. A provider may report another wallet while it installs.
    window.addEventListener("message", (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as PageMessageEnvelope | undefined;
      if (isPageRequestEnvelope(data)) {
        void relay(data);
      } else if (data?.type === SITE_MODE_REQUEST && !modeAsked) {
        modeAsked = true;
        messenger.sendMessage("getSiteWalletMode", undefined).then(
          ({ useGleam }) => postSiteMode(useGleam),
          () => postSiteMode(false),
        );
      } else if (isOtherWalletEnvelope(data) && data.permissions !== undefined) {
        if (!relayed.newPermissions(data.permissions)) return;
        messenger
          .sendMessage("reportOtherWallet", { walletName: data.walletName, used: true, permissions: data.permissions })
          .catch(() => undefined);
      } else if (isOtherWalletEnvelope(data) && relayed.firstReport(data.used)) {
        messenger
          .sendMessage("reportOtherWallet", { walletName: data.walletName, used: data.used })
          .catch(() => undefined);
      }
    });

  // Drops events for another origin. A tab can navigate between the background's tab query and this send.
    messenger.onMessage("providerEvent", (message) => {
      if (message.data.origin !== location.origin) return;
      postProviderEvent(message.data.event, message.data.data);
    });
    messenger.onMessage("siteWalletMode", (message) => {
      if (message.data.origin !== location.origin) return;
      postSiteMode(message.data.useGleam);
    });

    await injectScript("/provider.js", { keepInDom: false });
  },
});
