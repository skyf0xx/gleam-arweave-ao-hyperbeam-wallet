import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { createWindowMessageTransport, installProvider } from "@gleam/provider";
// Vite inlines only this one field from package.json. WXT sets the manifest version from the same field.
import { version as WALLET_VERSION } from "../../package.json";

// Runs in the page world. Loaded with `injectScript`, not `world: "MAIN"`, which only Chromium supports. Its calls reach the content script as postMessage messages.
export default defineUnlistedScript(() => {
  installProvider({ transport: createWindowMessageTransport(), walletVersion: WALLET_VERSION });
});
