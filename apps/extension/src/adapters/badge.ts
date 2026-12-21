import { browser } from "wxt/browser";
import type { BadgePort } from "@gleam/core";
import type { LockIndicatorPort } from "@gleam/runtime/src/platform.ts";
import type { PriceTickerPort } from "@gleam/runtime/src/price-ticker.ts";

// The attention dot replaces the price ticker on the toolbar badge until it clears.
const BADGE_BACKGROUND = "#4a0d9a";
const BADGE_TEXT = "#ffffff";
let dotVisible = false;
let tickerText = "";

async function renderBadge(): Promise<void> {
  const text = dotVisible ? "•" : tickerText;
  await browser.action.setBadgeText({ text });
  if (!text) return;
  await browser.action.setBadgeBackgroundColor({ color: BADGE_BACKGROUND });
  await browser.action.setBadgeTextColor({ color: BADGE_TEXT });
}

export const actionBadge: BadgePort = {
  async setDot(visible) {
    dotVisible = visible;
    await renderBadge();
  },
};

export const actionPriceTicker: PriceTickerPort = {
  async setText(text) {
    tickerText = text;
    await renderBadge();
  },
};

export const actionLockIcon: LockIndicatorPort = {
  async setLocked(locked) {
    const suffix = locked ? "-locked" : "";
    await browser.action.setIcon({
      path: {
        16: `/icon/16${suffix}.png`,
        32: `/icon/32${suffix}.png`,
        48: `/icon/48${suffix}.png`,
        128: `/icon/128${suffix}.png`,
      },
    });
  },
};
