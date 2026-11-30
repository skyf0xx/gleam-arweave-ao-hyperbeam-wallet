import { registerPlugin } from "@capacitor/core";
import type { ConnectionStatus, NetworkPlugin } from "@capacitor/network";
import type { ConnectivityPort } from "@gleam/app/src/app-platform/types.ts";

/**
 * The OS's view of the connection, for Airgap mode's "appears to be
 * online" warning. The plugin asks the OS and sends no request of its own.
 *
 * Registered by name, as `secure-screen.ts` does, so the package's web
 * fallback stays out of the bundle; only its types are imported. Where the
 * plugin can't answer (the browser preview) the device reads as offline.
 */
export function createConnectivity(plugin = registerPlugin<NetworkPlugin>("Network")): ConnectivityPort {
  const report = (error: unknown) => console.error("Couldn't read the network status.", error);
  return {
    subscribe(onChange) {
      let active = true;
      const update = (status: ConnectionStatus) => {
        if (active) onChange(status.connected);
      };
      const listener = plugin.addListener("networkStatusChange", update);
      listener.catch(report);
      plugin.getStatus().then(update, report);
      return () => {
        active = false;
        listener.then((handle) => handle.remove()).catch(() => {});
      };
    },
  };
}
