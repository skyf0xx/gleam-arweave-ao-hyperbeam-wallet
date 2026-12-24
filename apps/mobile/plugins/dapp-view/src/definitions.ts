import type { PluginListenerHandle } from "@capacitor/core";

export {
  NATIVE_BRIDGE_EVENT as DAPP_VIEW_EVENT,
  NATIVE_BRIDGE_HANDLER as DAPP_VIEW_HANDLER,
} from "@gleam/messaging/src/page-protocol.ts";

export interface DappViewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DappViewOpenOptions {
  /** Must be http or https. Other URLs fire `loadError` and leave the view blank. */
  url: string;
  /** Runs at document start in the main frame of every page. */
  providerScript: string;
  frame: DappViewRect;
}

export interface DappViewMessage {
  /** Set by the platform. The page can't change it. `"null"` for an opaque origin. */
  origin: string;
  isMainFrame: boolean;
  /** Only strings come through. Android's listener sends nothing else. */
  data: string;
}

export interface DappViewNavigation {
  url: string;
  canGoBack: boolean;
  loading: boolean;
  /** The page's `<title>`. The page sets it, so treat it as untrusted. Empty before the page has one. */
  title?: string;
}

export interface DappViewPageIcon {
  /** The main frame's origin when the icon was read. `null` when no page is open. */
  origin: string | null;
  /**
   * The page's icon as a base64 `data:image/…` URL, or `null` if no icon loads.
   * The icon is fetched without the view's cookies, over https only.
   * Its size is capped at `PAGE_ICON_MAX_BYTES`.
   */
  dataUrl: string | null;
}

export const PAGE_ICON_MAX_BYTES = 65_536;

export interface DappViewLoadError {
  url: string;
  message: string;
}

export interface DappViewPlugin {
  /** Replaces any open view. The view also closes when the wallet WebView reloads. */
  open(options: DappViewOpenOptions): Promise<void>;
  close(): Promise<void>;
  goBack(): Promise<void>;
  reload(): Promise<void>;
  /**
   * Closes any open view first. Its page can then no longer write state back.
   * Then deletes the view's cookies, storage and caches, service workers
   * and Cache Storage included, so no site keeps a session past the clear.
   */
  clearData(): Promise<void>;
  /** Delivers `data` only if the main frame is still at `targetOrigin`. `delivered` reports whether it was. */
  postMessage(options: { data: string; targetOrigin: string }): Promise<{ delivered: boolean }>;
  /** Tries `apple-touch-icon`, then `icon` links, then `/favicon.ico`. The page picks the links. Callers must check `origin`. */
  pageIcon(): Promise<DappViewPageIcon>;
  setFrame(options: { frame: DappViewRect }): Promise<void>;
  /**
   * The view sits above the whole wallet WebView. Anything drawn over it,
   * such as the approval sheet, needs the view hidden first. The page keeps
   * running while hidden.
   */
  setHidden(options: { hidden: boolean }): Promise<void>;
  addListener(eventName: "message", listener: (message: DappViewMessage) => void): Promise<PluginListenerHandle>;
  addListener(eventName: "navigation", listener: (navigation: DappViewNavigation) => void): Promise<PluginListenerHandle>;
  addListener(eventName: "loadError", listener: (error: DappViewLoadError) => void): Promise<PluginListenerHandle>;
  removeAllListeners(): Promise<void>;
}
