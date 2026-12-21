import type { DappViewMessage, DappViewNavigation, DappViewPlugin, DappViewRect } from "@gleam/dapp-view";
import {
  createOtherWalletDedup,
  EVENT,
  handlePageRequest,
  OTHER_WALLET,
  PROVIDER_SURFACE_METHODS,
  REQUEST,
  SITE_MODE,
  SITE_MODE_REQUEST,
  type PageEventEnvelope,
  type PageMessageEnvelope,
  type PageSiteModeEnvelope,
} from "@gleam/messaging/src/page-protocol.ts";
import { httpOrigin, isExactHttpOrigin } from "@gleam/core/src/models/site-origin.ts";
import type { ProtocolMap } from "@gleam/messaging/src/protocol.ts";
import type { TabPush, TabsPort } from "@gleam/runtime";
import { serveOnce } from "./comlink-guard";
import { TABS_REQUEST } from "./dapp-tabs";

export interface PageRuntime {
  pageCall(type: string, data: unknown, origin: string, tabId: number | undefined): Promise<unknown>;
  tabClosed(tabId: number): Promise<void>;
}

export type DappViewBridgePlugin = Pick<DappViewPlugin, "open" | "close" | "postMessage" | "reload" | "setHidden" | "addListener">;

export interface DappBridge {
  open(options: { url: string; frame: DappViewRect }): Promise<void>;
  close(): Promise<void>;
  setHidden(hidden: boolean): Promise<void>;
  tabs: TabsPort;
  subscribe(onChange: () => void): () => void;
}

/**
 * Returns the origin a message may act as, or null to drop it. Only the top
 * frame speaks for the page. Only an exact http or https origin passes. The
 * origin is the one native read from the sending frame. Nothing in the message
 * sets it.
 */
export function attestedOrigin(message: DappViewMessage): string | null {
  if (message.isMainFrame !== true) return null;
  return isExactHttpOrigin(message.origin) ? message.origin : null;
}

function parseEnvelope(data: unknown): PageMessageEnvelope | null {
  if (typeof data !== "string") return null;
  let envelope: unknown;
  try {
    envelope = JSON.parse(data);
  } catch {
    return null;
  }
  return envelope !== null && typeof envelope === "object" && !Array.isArray(envelope)
    ? (envelope as PageMessageEnvelope)
    : null;
}

/**
 * Relays a page's envelopes to the runtime as the content-script tier, on the
 * attested origin. The dispatcher then applies the same checks as in the
 * extension. Replies go only to the origin the request came from. Each
 * cross-origin load gets a new tab id. A push meant for one site can't reach
 * the next site through a reused id.
 */
export function createDappBridge({
  plugin,
  runtime,
  providerScript,
}: {
  plugin: DappViewBridgePlugin;
  runtime: PageRuntime;
  providerScript: string;
}): DappBridge & { listening: Promise<void> } {
  let tab: { id: number; url: string } | null = null;
  let lastTabId = 0;
  const freshRelays = () => ({ modeAsked: false, otherWallet: createOtherWalletDedup() });
  let relayed = freshRelays();
  const subscribers = new Set<() => void>();
  const notify = () => {
    for (const onChange of [...subscribers]) onChange();
  };

  const replaceTab = (next: { id: number; url: string } | null): void => {
    if (tab) runtime.tabClosed(tab.id).catch(() => undefined);
    tab = next;
    relayed = freshRelays();
    notify();
  };

  const webTab = (): { id: number; url: string; origin: string } | null => {
    const origin = tab ? httpOrigin(tab.url) : null;
    return tab && origin ? { ...tab, origin } : null;
  };

  const post = async (envelope: PageMessageEnvelope, targetOrigin: string): Promise<boolean> => {
    const { delivered } = await plugin.postMessage({ data: JSON.stringify(envelope), targetOrigin });
    return delivered;
  };

  const reply = (envelope: PageMessageEnvelope, origin: string): void => {
    post(envelope, origin).catch(() => undefined);
  };

  async function onMessage(message: DappViewMessage): Promise<void> {
    const origin = attestedOrigin(message);
    if (!origin) return;
    const envelope = parseEnvelope(message.data);
    if (!envelope) return;
    const current = webTab();
    const tabId = current?.origin === origin ? current.id : undefined;

    if (
      envelope.type === REQUEST &&
      typeof envelope.id === "string" &&
      PROVIDER_SURFACE_METHODS.includes(envelope.method)
    ) {
      await handlePageRequest(
        envelope,
        (method, params) => runtime.pageCall("providerCall", { method, params }, origin, tabId),
        (response) => reply(response, origin),
      );
    } else if (envelope.type === SITE_MODE_REQUEST) {
      if (relayed.modeAsked) return;
      relayed.modeAsked = true;
      const useGleam = await runtime.pageCall("getSiteWalletMode", undefined, origin, tabId).then(
        (mode) => (mode as { useGleam?: unknown } | null)?.useGleam === true,
        // On failure, the other wallet keeps the site. The page should not wait
        // for an answer.
        () => false,
      );
      reply({ type: SITE_MODE, useGleam } satisfies PageSiteModeEnvelope, origin);
    } else if (envelope.type === OTHER_WALLET) {
      const { walletName, used, permissions } = envelope;
      if (Array.isArray(permissions)) {
        if (!relayed.otherWallet.newPermissions(permissions)) return;
      } else if (!relayed.otherWallet.firstReport(used)) {
        return;
      }
      await runtime.pageCall("reportOtherWallet", { walletName, used, permissions }, origin, tabId).catch(() => undefined);
    }
  }

  function onNavigation({ url }: DappViewNavigation): void {
    if (typeof url !== "string") return;
    const origin = httpOrigin(url);
    if (tab && origin !== null && httpOrigin(tab.url) === origin) {
      tab.url = url;
      notify();
    } else {
      lastTabId += 1;
      replaceTab({ id: lastTabId, url });
    }
  }

  const tabs: TabsPort = {
    async webTabs() {
      const current = webTab();
      return current ? [{ id: current.id, url: current.url }] : [];
    },
    async activeTab() {
      const current = webTab();
      return current ? { id: current.id, url: current.url } : undefined;
    },
    async reload(tabId) {
      if (webTab()?.id === tabId) await plugin.reload();
    },
    // Posts to the origin the push is for. A page that navigated elsewhere never gets it.
    async send<K extends TabPush>(tabId: number, type: K, data: Parameters<ProtocolMap[K]>[0]) {
      const current = webTab();
      if (!current || current.id !== tabId) throw new Error("That page is no longer open.");
      if (type === "providerEvent") {
        const { origin, event, data: payload } = data as Parameters<ProtocolMap["providerEvent"]>[0];
        const envelope: PageEventEnvelope = { type: EVENT, event, data: payload };
        if (!(await post(envelope, origin))) throw new Error("That page is no longer open.");
        return;
      }
      const { origin, useGleam } = data as Parameters<ProtocolMap["siteWalletMode"]>[0];
      const envelope: PageSiteModeEnvelope = { type: SITE_MODE, useGleam };
      if (!(await post(envelope, origin))) throw new Error("That page is no longer open.");
    },
  };

  const listening = Promise.all([
    plugin.addListener("message", (message) => {
      void onMessage(message).catch(() => undefined);
    }),
    plugin.addListener("navigation", onNavigation),
  ]).then(() => undefined);

  return {
    async open({ url, frame }) {
      await plugin.open({ url, frame, providerScript });
      notify();
    },
    async close() {
      // The wallet drops the page even if native fails to report the close.
      try {
        await plugin.close();
      } finally {
        replaceTab(null);
      }
    },
    setHidden: (hidden) => plugin.setHidden({ hidden }),
    tabs,
    subscribe(onChange) {
      subscribers.add(onChange);
      return () => {
        subscribers.delete(onChange);
      };
    },
    listening,
  };
}

export function serveDappTabs(worker: Worker, tabs: TabsPort): void {
  serveOnce(worker, TABS_REQUEST, tabs, ["webTabs", "activeTab", "reload", "send"]);
}
