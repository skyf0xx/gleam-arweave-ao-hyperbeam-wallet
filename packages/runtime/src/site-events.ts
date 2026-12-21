import { missingPermissions, isWatchWalletMethod } from "@gleam/core";
import { isSecureSigningOrigin } from "@gleam/core/src/policy/index.ts";
import {
  PROVIDER_EVENT,
  type ConnectEventPayload,
  type DisconnectEventPayload,
  type ProviderEventName,
  type WalletSwitchEventPayload,
} from "@gleam/messaging/src/page-protocol.ts";
import type { ApprovalHandler } from "./handlers/approval";
import { webOrigin, type SiteWalletHandler } from "./handlers/site-wallet";
import { sameSite } from "./same-site";
import type { TabsPort } from "./platform";

interface SiteEventsDeps {
  tabs: TabsPort;
  siteWallet: SiteWalletHandler;
  approval: Pick<ApprovalHandler, "findActiveGrant" | "getConnectedApps">;
  activeWallet: () => Promise<{ address: string; method: Parameters<typeof isWatchWalletMethod>[0] } | null>;
}

export function createSiteEvents({ tabs, siteWallet, approval, activeWallet }: SiteEventsDeps) {
  /** A tab query can't express "exact origin, any path" directly, so this filters by hand. */
  async function findTabsForOrigin(origin: string): Promise<number[]> {
    const ids: number[] = [];
    for (const tab of await tabs.webTabs()) {
      if (typeof tab.id !== "number" || !tab.url) continue;
      if (webOrigin(tab.url) === origin) ids.push(tab.id);
    }
    return ids;
  }

  async function favIconFor(origin: string): Promise<string | null> {
    try {
      for (const tab of await tabs.webTabs()) {
        if (!tab.url || !tab.favIconUrl) continue;
        if (webOrigin(tab.url) === origin) return tab.favIconUrl;
      }
    } catch {
      // A missing icon only means the letter fallback.
    }
    return null;
  }

  /** A tab with no content script listening (e.g. mid-navigation) simply rejects that one send, swallowed rather than failing the caller. */
  async function emitProviderEventToOrigin<TName extends ProviderEventName>(
    origin: string,
    event: TName,
    data: TName extends typeof PROVIDER_EVENT.CONNECT
      ? ConnectEventPayload
      : TName extends typeof PROVIDER_EVENT.DISCONNECT
        ? DisconnectEventPayload
        : WalletSwitchEventPayload,
  ): Promise<void> {
    const tabIds = await findTabsForOrigin(origin);
    await Promise.all(
      tabIds.map((tabId) =>
        tabs.send(tabId, "providerEvent", { origin, event, data }).catch(() => undefined),
      ),
    );
  }

  /** The choice covers the whole site but a grant only its origin, so each tab gets its own origin's answer. */
  async function pushSiteWalletMode(origin: string): Promise<void> {
    const sends: Array<Promise<unknown>> = [];
    for (const tab of await tabs.webTabs()) {
      const tabOrigin = webOrigin(tab.url);
      if (typeof tab.id !== "number" || !tabOrigin || !sameSite(tabOrigin, origin)) continue;
      const tabId = tab.id;
      sends.push(
        siteWallet
          .mode(tabOrigin)
          .then(({ useGleam }) => tabs.send(tabId, "siteWalletMode", { origin: tabOrigin, useGleam }))
          .catch(() => undefined),
      );
    }
    await Promise.all(sends);
  }

  /** A dApp's own `disconnect()` only fires the `disconnect` event; this also returns `window.arweaveWallet` to forwarding elsewhere. */
  async function announceAccessEnded(origin: string): Promise<void> {
    await siteWallet.setUseGleam(origin, false);
    await emitProviderEventToOrigin(origin, PROVIDER_EVENT.DISCONNECT, {});
    await pushSiteWalletMode(origin);
  }

  /** Sites with a grant hear `disconnect`; the rest were chosen in the popup and only switch back. */
  async function announceGleamSitesForgotten(revoked: string[]): Promise<void> {
    const forgotten = await siteWallet.forgetGleamSites();
    for (const origin of revoked) void announceAccessEnded(origin);
    for (const origin of forgotten) {
      if (!revoked.includes(origin)) void pushSiteWalletMode(origin);
    }
  }

  /** Reloads the active tab when it shows `origin`, so the dApp starts over with the wallet just chosen. */
  async function reloadActiveTabFor(origin: string): Promise<void> {
    const tab = await tabs.activeTab();
    if (typeof tab?.id !== "number" || !tab.url) return;
    if (webOrigin(tab.url) !== origin) return;
    await tabs.reload(tab.id).catch(() => undefined);
  }

  /** Pushed events carry an address only through this, so a page never hears one `getActiveAddress` would refuse it. */
  async function readableActiveAddress(origin: string): Promise<string | null> {
    if (!isSecureSigningOrigin(origin)) return null;
    const grant = await approval.findActiveGrant(origin);
    if (!grant || missingPermissions("getActiveAddress", grant.permissions).length > 0) return null;
    const wallet = await activeWallet();
    if (!wallet || isWatchWalletMethod(wallet.method)) return null;
    return wallet.address;
  }

  /** Every origin with a grant is considered, never every open tab, and each hears only the address it could read. */
  async function broadcastWalletSwitch(): Promise<void> {
    const grants = await approval.getConnectedApps();
    const origins = [...new Set(grants.map((grant) => grant.origin))];
    await Promise.all(
      origins.map(async (origin) => {
        const address = await readableActiveAddress(origin);
        if (address) await emitProviderEventToOrigin(origin, PROVIDER_EVENT.WALLET_SWITCH, { address });
      }),
    );
  }

  return {
    favIconFor,
    emitProviderEventToOrigin,
    pushSiteWalletMode,
    announceAccessEnded,
    announceGleamSitesForgotten,
    reloadActiveTabFor,
    readableActiveAddress,
    broadcastWalletSwitch,
  };
}
