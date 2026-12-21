import { registerPlugin } from "@capacitor/core";
import type { ConnectionStatus, NetworkPlugin } from "@capacitor/network";
import type { ConnectivityPort } from "@gleam/app/src/app-platform/types.ts";

/**
 * The plugin asks the OS and sends no request of its own. It is registered by
 * name, as `secure-screen.ts` does. That keeps the package's web fallback out of
 * the bundle. Where the plugin can't answer, as in the browser preview, the device
 * reads as offline.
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
