import "@gleam/app/src/app.css";
import { runtimePort } from "@/src/adapters/runtime";
import { createExtensionAppPlatform } from "@/src/adapters/app-platform";
import { mountRoot } from "@/src/mount-root";
import { PasskeyRoot } from "./src/PasskeyRoot";
import { returnToPopup } from "./src/return-to-popup";

const params = new URLSearchParams(location.search);
const mode = params.get("mode") === "setup" ? "setup" : "unlock";
const returnWindowId = Number.parseInt(params.get("return") ?? "", 10);

mountRoot(
  <PasskeyRoot
    mode={mode}
    runtime={runtimePort}
    onFinish={(reopenPopup) => void returnToPopup(reopenPopup && Number.isFinite(returnWindowId) ? returnWindowId : null)}
  />,
  createExtensionAppPlatform("window"),
);
