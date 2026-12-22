import { registerPlugin } from "@capacitor/core";
import type { PrivacyScreenPlugin } from "@capacitor-community/privacy-screen";
import type { SecureScreenPort } from "@gleam/app/src/app-platform/types.ts";

/**
 * On Android, `FLAG_SECURE` blocks screenshots and blanks the recents card. On
 * iOS, it covers only the app switcher. Blocking iOS screenshots needs
 * `preventScreenshots`, which `capacitor.config.ts` keeps off.
 */
export function createSecureScreen(plugin = registerPlugin<PrivacyScreenPlugin>("PrivacyScreen")): SecureScreenPort {
  let holders = 0;
  const report = (error: unknown) => console.error("Couldn't change the privacy screen.", error);
  return {
    protect() {
      holders += 1;
      if (holders === 1) plugin.enable().catch(report);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        holders -= 1;
        if (holders === 0) plugin.disable().catch(report);
      };
    },
  };
}
