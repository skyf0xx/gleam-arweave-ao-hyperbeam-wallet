import { browser } from "wxt/browser";

// `action.openPopup` needs a focused window and may fail. The toolbar icon always works.
export async function returnToPopup(windowId: number | null): Promise<void> {
  if (windowId !== null) {
    try {
      await browser.windows.update(windowId, { focused: true });
      await browser.action.openPopup({ windowId });
    } catch {
    // The window was closed, or this Chrome can't open the popup itself.
    }
  }
  window.close();
}
