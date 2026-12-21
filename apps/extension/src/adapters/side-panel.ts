import { browser } from "wxt/browser";
import type { SidePanelPort } from "@gleam/app/src/app-platform/types.ts";

// Looks up the window id on load. `sidePanel.open` needs that id and a live user gesture.
export function createSidePanelPort(surface: "popup" | "sidepanel"): SidePanelPort {
  const windows = browser.windows as typeof browser.windows | undefined;
  const windowId: Promise<number | undefined> = surface === "popup" && windows
    ? windows.getCurrent().then((win) => win.id, () => undefined)
    : Promise.resolve(undefined);
  return {
    docked: surface === "sidepanel",
    async toggle() {
      if (surface === "popup") {
        const id = await windowId;
        if (id === undefined) return;
        await browser.sidePanel.open({ windowId: id });
        window.close();
        return;
      }
      // `action.openPopup` from an extension page needs Chrome 127. On an older browser the panel stays open instead.
      await browser.action.openPopup();
      window.close();
    },
  };
}
