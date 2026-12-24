import type { DappBrowserPort } from "@gleam/app/src/app-platform/types.ts";
import type { DappViewPlugin } from "@gleam/dapp-view";
import type { DappBridge } from "./dapp-bridge";

export type DappBrowserPlugin = Pick<DappViewPlugin, "goBack" | "reload" | "setFrame" | "clearData" | "pageIcon" | "addListener">;

export interface MobileDappBrowser extends DappBrowserPort {
  setSheetUp(up: boolean): Promise<void>;
}

/**
 * Pages open and close only through the bridge. The runtime hears every tab close.
 * The native view is hidden while the screen covers it or the approval sheet is up.
 */
export function createDappBrowser({ bridge, plugin }: { bridge: DappBridge; plugin: DappBrowserPlugin }): MobileDappBrowser {
  let sheetUp = false;
  let screenCovers = false;
  const apply = () => bridge.setHidden(sheetUp || screenCovers);

  return {
    async open(options) {
      screenCovers = false;
      await bridge.open(options);
      if (sheetUp) await apply();
    },
    async close() {
      screenCovers = false;
      await bridge.close();
    },
    goBack: () => plugin.goBack(),
    reload: () => plugin.reload(),
    setFrame: (frame) => plugin.setFrame({ frame }),
    setHidden(hidden) {
      screenCovers = hidden;
      return apply();
    },
    async clearSiteData() {
      // Closes through the bridge. Closing the plugin alone would leave the runtime holding a tab that is gone.
      // The plugin deletes cookies, storage, caches, service workers and Cache Storage,
      // so "Clear site data" and wallet reset sign every site out for good.
      await bridge.close();
      await plugin.clearData();
    },
    async pageIcon() {
      const { origin, dataUrl } = await plugin.pageIcon();
      return origin !== null && dataUrl !== null ? { origin, dataUrl } : null;
    },
    setSheetUp(up) {
      sheetUp = up;
      return apply();
    },
    subscribe(listener) {
      const handles = [
        plugin.addListener("navigation", (event) => listener({ kind: "navigation", ...event })),
        plugin.addListener("loadError", (event) => listener({ kind: "loadError", ...event })),
      ];
      return () => {
        for (const handle of handles) handle.then((registered) => registered.remove()).catch(() => undefined);
      };
    },
  };
}
