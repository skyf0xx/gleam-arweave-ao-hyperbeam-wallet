import type { SiteNoticePort } from "@gleam/runtime/src/platform.ts";
import { openPopupWindow } from "@/src/popup-window";

/** Room for the site's icon, two lines of text and two buttons. */
const NOTICE_WINDOW_HEIGHT = 340;

/** Implements `SiteNoticePort` with the `notice` entrypoint in a short popup window. */
export const siteNoticeWindow: SiteNoticePort = {
  async showConnected({ origin, favIconUrl }) {
    const params = new URLSearchParams({ origin });
    if (favIconUrl) params.set("icon", favIconUrl);
    await openPopupWindow(`/notice.html?${params.toString()}`, NOTICE_WINDOW_HEIGHT);
  },
};
