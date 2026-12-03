import "@gleam/app/src/app.css";
import { ConnectedNotice } from "@gleam/app/src/screens/site-wallet/index.tsx";
import { createExtensionAppPlatform } from "@/src/adapters/app-platform";
import { mountRoot } from "@/src/mount-root";

/**
 * The "connected with Gleam" notice (`notice.html`), opened by
 * `adapters/site-notice.ts`. The background builds the URL: `?origin=` is
 * the site's origin and `?icon=` its favicon, if it has one.
 */
const params = new URLSearchParams(location.search);
const origin = params.get("origin");

if (origin) {
  mountRoot(<ConnectedNotice origin={origin} favIconUrl={params.get("icon")} />, createExtensionAppPlatform("window"));
} else {
  window.close();
}
