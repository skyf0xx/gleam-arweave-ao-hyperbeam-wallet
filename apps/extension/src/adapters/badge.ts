import { browser } from "wxt/browser";
import type { BadgePort } from "@gleam/core";
import type { LockIndicatorPort } from "@gleam/runtime/src/platform.ts";
import type { PriceTickerPort } from "@gleam/runtime/src/price-ticker.ts";

// The toolbar icon has one badge. The attention dot, which asks the person to
// do something, takes it over from the price ticker until it clears.
// White on a deep purple is about 11.6:1, which keeps the tiny badge text legible.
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

/** Implements `BadgePort` over `browser.action`: a single bullet. */
export const actionBadge: BadgePort = {
  async setDot(visible) {
    dotVisible = visible;
    await renderBadge();
  },
};

/** Implements `PriceTickerPort` on the same badge as the dot. */
export const actionPriceTicker: PriceTickerPort = {
  async setText(text) {
    tickerText = text;
    await renderBadge();
  },
};

/** Implements `LockIndicatorPort` by swapping the toolbar icon for its locked variant. */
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
