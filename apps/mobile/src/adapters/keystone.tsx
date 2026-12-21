import { lazy, Suspense } from "react";
import type { HardwareConnectView, HardwareConnectViewProps } from "@gleam/app/src/app-platform/types.ts";
import { t } from "@gleam/app/src/i18n/index.tsx";
import type { DeviceSignPanel } from "@gleam/app/src/approval/device-panels.tsx";

const cameraDeniedHelp = () => t("extension.cameraDeniedHelpMobile");

// Loaded on first use. The Keystone libraries stay out of the startup parse.
const keystone = () => import("@gleam/keystone");

const LazyPanel = lazy(async () => ({
  default: (await keystone()).createKeystonePanel({ cameraDeniedHelp }),
}));

const LazyConnectView = lazy(async () => {
  const { KeystoneConnectView } = await keystone();
  return {
    default: (props: HardwareConnectViewProps & { airgap?: boolean }) => (
      <KeystoneConnectView {...props} cameraDeniedHelp={cameraDeniedHelp} />
    ),
  };
});

// Scans with `getUserMedia`, not the native plugin. An animated UR needs every camera frame. The plugin returns one code per scan.
export const KeystonePanel: DeviceSignPanel = (props) => (
  <Suspense fallback={null}>
    <LazyPanel {...props} />
  </Suspense>
);

export const KeystoneConnect: HardwareConnectView = (props) => (
  <Suspense fallback={null}>
    <LazyConnectView {...props} />
  </Suspense>
);

export const AirgapConnect: HardwareConnectView = (props) => (
  <Suspense fallback={null}>
    <LazyConnectView {...props} airgap />
  </Suspense>
);
