import { browser } from "wxt/browser";
import type { ConnectTarget } from "@gleam/app/src/app-platform/types.ts";

/**
 * Opens the connect page in a tab. Keystone's camera prompt doesn't show
 * reliably in the action popup, and Ledger's WebHID chooser needs a click
 * on an extension page; the popup closes when either takes focus.
 */
export async function openConnectPage(target: ConnectTarget): Promise<void> {
  await browser.tabs.create({ url: browser.runtime.getURL(`/connect.html?device=${target}` as never) });
}
