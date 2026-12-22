import { browser } from "wxt/browser";

const POPUP_WINDOW_WIDTH = 390;
const POPUP_WINDOW_HEIGHT = 640;

export function openPopupWindow(url: string, height = POPUP_WINDOW_HEIGHT) {
  return browser.windows.create({
    url,
    type: "popup",
    width: POPUP_WINDOW_WIDTH,
    height,
    focused: true,
  });
}
