import { describe, expect, it, vi } from "vitest";
import { createCameraPermission, type CameraPermissionPlugin } from "./camera-permission";

function plugin(state: string): CameraPermissionPlugin {
  return {
    checkPermissions: async () => ({ camera: state }),
    requestPermissions: async () => ({ camera: state }),
    openSettings: vi.fn(async () => undefined),
  };
}

describe("createCameraPermission", () => {
  it.each([
    ["granted", "granted"],
    ["prompt", "prompt"],
    ["prompt-with-rationale", "prompt"],
    ["denied", "denied"],
    ["limited", "denied"],
  ])("reads the plugin's %s as %s", async (state, expected) => {
    const camera = createCameraPermission(plugin(state));
    expect(await camera.status()).toBe(expected);
    expect(await camera.request()).toBe(expected);
  });

  it("opens the app's settings page", async () => {
    const native = plugin("denied");
    await createCameraPermission(native).openSettings();
    expect(native.openSettings).toHaveBeenCalled();
  });
});
