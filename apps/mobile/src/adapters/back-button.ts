import { App } from "@capacitor/app";
import type { BackButtonPort } from "@gleam/app/src/app-platform/types.ts";

/**
 * With a listener registered, the OS default (go back, then close) is off.
 * An unused press minimises the app. Closing the activity would drop the unlocked session from memory.
 */
export function createBackButton(): BackButtonPort {
  return {
    subscribe(handler) {
      const listener = App.addListener("backButton", () => {
        if (!handler()) void App.minimizeApp();
      });
      return () => {
        void listener.then((handle) => handle.remove());
      };
    },
  };
}
