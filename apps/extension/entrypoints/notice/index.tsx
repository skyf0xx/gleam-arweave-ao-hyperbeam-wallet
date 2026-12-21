import "@gleam/app/src/app.css";
import { ConnectedNotice } from "@gleam/app/src/screens/site-wallet/index.tsx";
import { createExtensionAppPlatform } from "@/src/adapters/app-platform";
import { mountRoot } from "@/src/mount-root";

const params = new URLSearchParams(location.search);
const origin = params.get("origin");

if (origin) {
  mountRoot(<ConnectedNotice origin={origin} favIconUrl={params.get("icon")} />, createExtensionAppPlatform("window"));
} else {
  window.close();
}
