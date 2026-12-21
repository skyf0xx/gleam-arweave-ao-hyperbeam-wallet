import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export interface OverlayGuardPlugin {
  setGuarded(options: { guarded: boolean }): Promise<void>;
  addListener(event: "touchBlocked", listener: () => void): Promise<PluginListenerHandle>;
}

export interface OverlayGuard {
  setGuarded(guarded: boolean): void;
  onTouchBlocked(listener: () => void): () => void;
}

// Sends a change only when it differs from the last one. The sheet reports every request it shows.
export function createOverlayGuard(plugin = registerPlugin<OverlayGuardPlugin>("OverlayGuard")): OverlayGuard {
  let current = false;
  return {
    setGuarded(guarded) {
      if (guarded === current) return;
      current = guarded;
      plugin.setGuarded({ guarded }).catch((error: unknown) => console.error("Couldn't change the overlay guard.", error));
    },
    onTouchBlocked(listener) {
      const handle = plugin.addListener("touchBlocked", listener);
      return () => {
        void handle.then((h) => h.remove()).catch(() => undefined);
      };
    },
  };
}
