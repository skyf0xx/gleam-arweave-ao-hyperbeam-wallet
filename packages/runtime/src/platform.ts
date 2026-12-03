import type {
  ApprovalPresenterPort,
  BadgePort,
  CloudFilePort,
  DeviceKeyPort,
  DownloadPort,
  SessionKeyStorePort,
  StoragePort,
  TimerPort,
} from "@gleam/core";
import type { ProtocolMap } from "@gleam/messaging/src/protocol.ts";
import type { AnnouncementTarget } from "./handlers/announcements";
import type { SiteTab } from "./handlers/site-wallet";
import type { PriceTickerPort } from "./price-ticker";

/** `ProtocolMap` messages the runtime pushes to a site's open pages. */
export type TabPush = "providerEvent" | "siteWalletMode";

/**
 * The browser tabs showing web pages, which connected dApps run in. The
 * runtime decides which tabs hear a push; this only finds and reaches them.
 */
export interface TabsPort {
  /** Every open tab showing an http(s) page. */
  webTabs(): Promise<SiteTab[]>;
  /** The tab the user is looking at, if any. */
  activeTab(): Promise<SiteTab | undefined>;
  reload(tabId: number): Promise<void>;
  /** Rejects when nothing in that tab is listening, as in a tab mid-navigation. */
  send<K extends TabPush>(tabId: number, type: K, data: Parameters<ProtocolMap[K]>[0]): Promise<void>;
}

/**
 * Tells the user that a site's wallet button connected Gleam without a
 * prompt, with a way to disconnect. Informational: nothing waits on it.
 */
export interface SiteNoticePort {
  showConnected(site: { origin: string; favIconUrl: string | null }): Promise<void>;
}

/** Shows on the wallet's icon whether the vault is locked. */
export interface LockIndicatorPort {
  setLocked(locked: boolean): Promise<void>;
}

/**
 * Everything `createRuntime` needs from the shell it runs in. A shell
 * builds one of these from its own adapters; the runtime never reaches
 * past it to a platform API.
 */
export interface Platform {
  storage: StoragePort;
  sessionKeys: SessionKeyStorePort;
  approvalPresenter: ApprovalPresenterPort;
  /** Its `every` listeners are registered while `createRuntime` runs. */
  timer: TimerPort;
  deviceKey: DeviceKeyPort;
  badge: BadgePort;
  lockIndicator: LockIndicatorPort;
  /** Where the price ticker shows. Absent on a shell with no icon to put it on. */
  priceTicker?: PriceTickerPort;
  downloads: DownloadPort;
  /** Where the vault backup is kept. Absent on a shell that has nowhere to keep one. */
  cloudFile?: CloudFilePort;
  tabs: TabsPort;
  /** Absent on a shell where no other wallet extension can answer a site. */
  siteNotice?: SiteNoticePort;
  /** The wallet's release version, as reported to the scans API. */
  version(): string;
  /** Which shell this is, so an announcement can target the ones that don't update themselves. */
  shell: AnnouncementTarget["shell"];
  /** True in a development build, which also takes site messages from localhost. */
  dev: boolean;
}
