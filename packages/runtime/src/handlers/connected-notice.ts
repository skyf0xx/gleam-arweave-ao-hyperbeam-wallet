import type { StoragePort } from "@gleam/core";
import { stringList } from "../guards";
import { updateStored } from "../storage-update";
import type { SiteNoticePort } from "../platform";
import { safeSiteIconUrl } from "./site-wallet";

/**
 * Origins switched to Gleam from the popup whose next connect, made from a
 * click, shows the "connected with Gleam" notice, as `string[]`. After
 * "Use Gleam here" the site's own button still names the other wallet, and
 * its connect resolves without a window, so the notice says which wallet
 * answered. Each origin sees it once.
 */
export const CONNECTED_NOTICE_KEY = "local:siteWallet:connectedNotice";

export interface ConnectedNoticeDeps {
  storage: StoragePort;
  port: SiteNoticePort | undefined;
  favIconFor: (origin: string) => Promise<string | null>;
}

export function createConnectedNotice({ storage, port, favIconFor }: ConnectedNoticeDeps) {
  const setArmed = (origin: string, armed: boolean) =>
    updateStored(storage, CONNECTED_NOTICE_KEY, (raw) => {
      const origins = stringList(raw).filter((entry) => entry !== origin);
      return armed ? [...origins, origin] : origins;
    });

  return {
    /** For "Use Gleam here": the site's next connect from a click explains itself. */
    async arm(origin: string): Promise<void> {
      if (port) await setArmed(origin, true);
    },

    /** For a connect the user approved in a window, which needs no notice after it. */
    async disarm(origin: string): Promise<void> {
      await setArmed(origin, false);
    },

    /**
     * For a connect that resolved without a window. Shows the notice when
     * the origin is armed and the page reported a click, then disarms it.
     * A connect a page makes by itself on load keeps it armed.
     */
    async connectedSilently(origin: string, userGesture: boolean): Promise<void> {
      if (!port || !userGesture) return;
      let armed = false;
      await updateStored(storage, CONNECTED_NOTICE_KEY, (raw) => {
        const origins = stringList(raw);
        armed = origins.includes(origin);
        return armed ? origins.filter((entry) => entry !== origin) : undefined;
      });
      if (armed) await port.showConnected({ origin, favIconUrl: safeSiteIconUrl(await favIconFor(origin)) });
    },
  };
}

export type ConnectedNotice = ReturnType<typeof createConnectedNotice>;
