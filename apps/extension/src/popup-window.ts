import { browser } from "wxt/browser";

const POPUP_WINDOW_WIDTH = 390;
const POPUP_WINDOW_HEIGHT = 640;

/**
 * Opens `url` in a focused popup window, by default of the size every Gleam
 * window uses. A notice that only reports something asks for less height.
 */
export function openPopupWindow(url: string, height = POPUP_WINDOW_HEIGHT) {
  return browser.windows.create({
    url,
    type: "popup",
    width: POPUP_WINDOW_WIDTH,
    height,
    focused: true,
  });
}
