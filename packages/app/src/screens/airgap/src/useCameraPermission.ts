import { useCallback, useEffect, useState } from "react";
import type { CameraPermission, CameraPermissionPort } from "../../../app-platform/types";

/**
 * The camera permission, checked again whenever the app comes back into
 * view, so turning it on in the OS settings carries straight on to the
 * scan. Without a port the camera's own prompt is the only one, so it
 * reads as granted. `undefined` while the first check runs.
 */
export function useCameraPermission(port: CameraPermissionPort | undefined) {
  const [status, setStatus] = useState<CameraPermission | undefined>(port ? undefined : "granted");

  const check = useCallback(() => {
    if (!port) return;
    // A failed check leaves the camera's own prompt to decide.
    port.status().then(setStatus, () => setStatus("granted"));
  }, [port]);

  useEffect(() => {
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [check]);

  const request = useCallback(async () => {
    if (!port) return;
    setStatus(await port.request().catch((): CameraPermission => "denied"));
  }, [port]);

  const openSettings = useCallback(async () => {
    await port?.openSettings().catch(() => undefined);
  }, [port]);

  return { status, request, openSettings, denied: () => setStatus("denied") };
}
