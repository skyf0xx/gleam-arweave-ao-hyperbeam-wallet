import { useEffect, useState } from "react";
import type { DeviceSignPanel, DeviceSignPanelProps } from "@gleam/app/src/approval/device-panels.tsx";
import { errorText } from "@gleam/app/src/i18n/errors.ts";
import { retryingOnce } from "@gleam/core/src/models/async.ts";

// Keeps the Keystone UR stack and Node polyfills off the approval page. Only a Keystone signing step uses them. A failed load is not cached. Try again remounts the panel, which loads it again.
const loadKeystonePanel = retryingOnce<DeviceSignPanel>(() => import("./keystone").then(({ KeystonePanel }) => KeystonePanel));

export function LazyKeystonePanel(props: DeviceSignPanelProps) {
  const [Panel, setPanel] = useState<DeviceSignPanel | null>(null);
  const { onError } = props;
  useEffect(() => {
    let mounted = true;
    loadKeystonePanel().then(
      (panel) => {
        if (mounted) setPanel(() => panel);
      },
      (error: unknown) => {
        if (mounted) onError(errorText(error));
      },
    );
    return () => {
      mounted = false;
    };
  }, [onError]);
  return Panel ? <Panel {...props} /> : <div aria-busy="true" />;
}
