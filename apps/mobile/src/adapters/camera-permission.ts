import { registerPlugin } from "@capacitor/core";
import type { CameraPermission, CameraPermissionPort } from "@gleam/app/src/app-platform/types.ts";

/** The app module's own `CameraPermissionPlugin` (Java on Android, Swift on iOS). */
export interface CameraPermissionPlugin {
  checkPermissions(): Promise<{ camera: string }>;
  requestPermissions(): Promise<{ camera: string }>;
  openSettings(): Promise<void>;
}

/** Android's `prompt-with-rationale` still shows the OS prompt, so it reads as `prompt`. */
function permission(state: string): CameraPermission {
  if (state === "granted") return "granted";
  if (state === "prompt" || state === "prompt-with-rationale") return "prompt";
  return "denied";
}

export function createCameraPermission(plugin = registerPlugin<CameraPermissionPlugin>("CameraPermission")): CameraPermissionPort {
  return {
    status: async () => permission((await plugin.checkPermissions()).camera),
    request: async () => permission((await plugin.requestPermissions()).camera),
    openSettings: () => plugin.openSettings(),
  };
}
