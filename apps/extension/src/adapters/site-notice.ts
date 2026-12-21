import type { SiteNoticePort } from "@gleam/runtime/src/platform.ts";
import { openPopupWindow } from "@/src/popup-window";

const NOTICE_WINDOW_HEIGHT = 340;

export const siteNoticeWindow: SiteNoticePort = {
  async showConnected({ origin, favIconUrl }) {
    const params = new URLSearchParams({ origin });
    if (favIconUrl) params.set("icon", favIconUrl);
    await openPopupWindow(`/notice.html?${params.toString()}`, NOTICE_WINDOW_HEIGHT);
  },
};
