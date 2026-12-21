import { browser } from "wxt/browser";
import type { ConnectTarget } from "@gleam/app/src/app-platform/types.ts";

// Opens the connect page in a tab. Keystone's camera prompt does not show reliably in the action popup. WebHID's chooser needs an extension page.
export async function openConnectPage(target: ConnectTarget): Promise<void> {
  await browser.tabs.create({ url: browser.runtime.getURL(`/connect.html?device=${target}` as never) });
}
