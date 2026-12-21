import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

/**
 * On Android, a permission dialog pauses the activity while the user is still
 * in the app. This listens for the activity to stop instead. On iOS, `pause`
 * means the app went to the background.
 */
export function onAppAway(listener: () => void): void {
  if (Capacitor.getPlatform() === "android") {
    void App.addListener("appStateChange", ({ isActive }) => {
      if (!isActive) listener();
    });
  } else {
    void App.addListener("pause", listener);
  }
}
