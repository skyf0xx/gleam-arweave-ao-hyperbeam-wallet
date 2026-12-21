import type * as Comlink from "comlink";
import type { CallerContext } from "@gleam/messaging/src/caller.ts";
import type { WalletState } from "@gleam/core";
import { isExactHttpOrigin } from "@gleam/core/src/models/site-origin.ts";
import type { Runtime } from "@gleam/runtime";
import { BACKGROUND_MESSAGES, type BackgroundMessage } from "@gleam/runtime/src/dispatch/methods.ts";
import { exposeMethods } from "../adapters/comlink-guard";
import { createPointsLinks, type PointsLinkOutcome } from "./points-link";

export interface RuntimeHost {
  dispatch(type: string, data: unknown): Promise<unknown>;
  pageCall(type: string, data: unknown, origin: string, tabId: number | undefined): Promise<unknown>;
  tabClosed(tabId: number): Promise<void>;
  resume(): Promise<void>;
  openLink(url: string): Promise<PointsLinkOutcome>;
}

export interface WorkerLifecycle {
  onResume(): void;
  onLinkNotice?(message: string): void;
}

const WALLET_UI: CallerContext = { tier: "extension" };

function messageType(type: unknown): BackgroundMessage {
  // `hasOwn` also refuses inherited names, like `constructor`.
  if (typeof type !== "string" || !Object.hasOwn(BACKGROUND_MESSAGES, type)) {
    throw new Error(`Gleam has no "${String(type)}" message.`);
  }
  return type as BackgroundMessage;
}

type HostedRuntime = Pick<Runtime, "dispatch" | "dispatchSite" | "onTabClosed">;

export function createRuntimeHost(runtime: HostedRuntime, lifecycle: WorkerLifecycle): RuntimeHost {
  const links = createPointsLinks(runtime, (message) => lifecycle.onLinkNotice?.(message));
  return {
    async resume() {
      lifecycle.onResume();
    },
    async dispatch(type, data) {
      const result = await runtime.dispatch(messageType(type), data, WALLET_UI);
      if (type === "getState") links.stateSeen(result as WalletState);
      return result;
    },
    // The dApp view's page gets the content-script tier. The dispatcher then applies its method, grant and secure-origin checks.
    async pageCall(type, data, origin, tabId) {
      if (!isExactHttpOrigin(origin)) throw new Error("A page call needs the page's http(s) origin.");
      const caller: CallerContext = { tier: "contentScript", origin, tabId: typeof tabId === "number" ? tabId : undefined };
      return runtime.dispatch(messageType(type), data, caller);
    },
    async tabClosed(tabId) {
      if (typeof tabId === "number") runtime.onTabClosed(tabId);
    },
    openLink: (url) => links.open(url),
  };
}

export function exposeRuntimeHost(
  runtime: HostedRuntime,
  lifecycle: WorkerLifecycle,
  endpoint: Comlink.Endpoint,
): void {
  exposeMethods(createRuntimeHost(runtime, lifecycle), ["dispatch", "pageCall", "tabClosed", "resume", "openLink"], endpoint);
}
