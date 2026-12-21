import type { TabsPort } from "@gleam/runtime";
import { requestChannel, type WorkerScope } from "./comlink-guard";

export const TABS_REQUEST = "gleam:dapp-tabs";

export function createWorkerTabs(scope: WorkerScope): TabsPort {
  const tabs = requestChannel<TabsPort>(scope, TABS_REQUEST);
  return {
    webTabs: () => tabs.webTabs(),
    activeTab: () => tabs.activeTab(),
    reload: (tabId) => tabs.reload(tabId),
    send: (tabId, type, data) => tabs.send(tabId, type, data),
  };
}
