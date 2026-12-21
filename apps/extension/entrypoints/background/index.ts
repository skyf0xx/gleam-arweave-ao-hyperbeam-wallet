import { createGoogleDriveFile } from "@gleam/core/src/backup/google-drive.ts";
import { createGoogleAuth } from "@/src/adapters/google-auth";
import { defineBackground } from "wxt/utils/define-background";
import { browser } from "wxt/browser";
import { messenger } from "@/src/adapters/runtime";
import { WxtStoragePort } from "@/src/adapters/storage";
import { keyringFileUrls, listenForKeyringConnections, sessionKeyStore } from "@/src/adapters/session-key-store";
import { WindowApprovalPresenter } from "@/src/adapters/windows";
import { restrictSessionStorageToTrustedContexts } from "@/src/adapters/session-access";
import { deviceKeyPort } from "@gleam/runtime/src/device-key-store.ts";
import { actionBadge, actionLockIcon, actionPriceTicker } from "@/src/adapters/badge";
import { alarmTimer } from "@/src/adapters/timer";
import { createDownloadPort, watchDownloadHistory } from "@/src/adapters/downloads";
import { createBrowserTabs } from "@/src/adapters/tabs";
import { siteNoticeWindow } from "@/src/adapters/site-notice";
import { BACKGROUND_MESSAGES, type BackgroundMessage } from "@gleam/runtime/src/dispatch/methods.ts";
import { callerContext, externalCallerContext } from "@/src/sender";
import { handleInstalledSitePages } from "@/src/site-pages";
import { createRuntime } from "@gleam/runtime/src/create-runtime.ts";
import type { Platform } from "@gleam/runtime/src/platform.ts";

// Caller contexts come from Chrome's `sender`, never from the message body.
const extensionBaseUrl = browser.runtime.getURL("");

void restrictSessionStorageToTrustedContexts();

const storage = new WxtStoragePort();
const platform: Platform = {
  storage,
  sessionKeys: sessionKeyStore,
  approvalPresenter: new WindowApprovalPresenter(storage),
  timer: alarmTimer,
  deviceKey: deviceKeyPort,
  badge: actionBadge,
  lockIndicator: actionLockIcon,
  priceTicker: actionPriceTicker,
  downloads: createDownloadPort(keyringFileUrls),
  cloudFile: createGoogleDriveFile(createGoogleAuth({ storage })),
  tabs: createBrowserTabs(messenger),
  siteNotice: siteNoticeWindow,
  version: () => browser.runtime.getManifest().version,
  shell: "extension",
  dev: import.meta.env.DEV,
};
// Add listeners synchronously at top level. MV3 wakes the worker only for listeners added in its first turn.
const runtime = createRuntime(platform);

// Keys are not cleared on suspend. Suspend also fires when the worker goes idle, which would lock wallets mid-session. Keys live in the offscreen keyring and session storage, which outlive the worker.

function registerMessage(type: BackgroundMessage): void {
  messenger.onMessage(
    type,
    (message) => runtime.dispatch(type, message.data, callerContext(message.sender, extensionBaseUrl)) as never,
  );
}

for (const type of Object.keys(BACKGROUND_MESSAGES) as BackgroundMessage[]) registerMessage(type);

export default defineBackground(() => {
  listenForKeyringConnections();
  // Takes the session lock before handling any event from this wake-up.
  runtime.start();

  // Site messages return true to keep the reply open. An attestation waits for the user in its window.
  browser.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
    void runtime.dispatchSite(message, externalCallerContext(sender)).then(sendResponse);
    return true;
  });

  browser.runtime.onStartup.addListener(() => runtime.onBrowserStartup());

  browser.tabs.onRemoved.addListener((tabId) => runtime.onTabClosed(tabId));

  watchDownloadHistory(browser.runtime.id);

  browser.idle.onStateChanged.addListener((state) => runtime.onIdleStateChanged(state));

  browser.runtime.onInstalled.addListener((details) => {
    runtime.onInstalled(details.reason);
    // Dev builds reload often. Opening the site from them would inflate install and uninstall counts.
    if (import.meta.env.PROD) {
      handleInstalledSitePages(details.reason, {
        version: browser.runtime.getManifest().version,
        openTab: (url) => browser.tabs.create({ url }),
        setUninstallUrl: (url) => browser.runtime.setUninstallURL(url),
      }).catch(() => {
      });
    }
  });
});
