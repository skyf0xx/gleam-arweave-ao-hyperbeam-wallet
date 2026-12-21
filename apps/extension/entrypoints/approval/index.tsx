import "@gleam/app/src/app.css";
import { createExtensionAppPlatform } from "@/src/adapters/app-platform";
import { ApprovalRoot } from "@gleam/app/src/approval/ApprovalRoot.tsx";
import { DEVICE_SIGN_PANELS } from "@/src/hardware/panels";
import { mountRoot } from "@/src/mount-root";

const requestId = new URLSearchParams(location.search).get("requestId")?.trim() ?? null;

mountRoot(<ApprovalRoot requestId={requestId} />, createExtensionAppPlatform("window", { signPanels: DEVICE_SIGN_PANELS }));
