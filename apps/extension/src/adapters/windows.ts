import { browser } from "wxt/browser";
import type { ApprovalPresenterPort, StoragePort } from "@gleam/core";
import { updateStored } from "@gleam/runtime/src/storage-update.ts";
import { openPopupWindow } from "@/src/popup-window";

// The requestId-to-windowId map is stored in `session:approvalWindows`. A restarted worker can still close, focus or notice a closed window. Updates go through `updateStored`.
const APPROVAL_WINDOW_PATH = "/approval.html";
const APPROVAL_WINDOWS_KEY = "session:approvalWindows";

type ApprovalWindowMap = Record<string, number>;

function isApprovalWindowMap(value: unknown): value is ApprovalWindowMap {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every((windowId) => typeof windowId === "number")
  );
}

function readMap(raw: unknown): ApprovalWindowMap {
  return isApprovalWindowMap(raw) ? raw : {};
}

export class WindowApprovalPresenter implements ApprovalPresenterPort {
  private readonly dismissedListeners = new Set<(requestId: string) => void>();
  private listeningForRemovals = false;

  constructor(private readonly storage: StoragePort) {}

  private async loadMap(): Promise<ApprovalWindowMap> {
    return readMap(await this.storage.get<unknown>(APPROVAL_WINDOWS_KEY));
  }

  private async untrack(requestId: string): Promise<number | undefined> {
    let windowId: number | undefined;
    await updateStored(this.storage, APPROVAL_WINDOWS_KEY, (current) => {
      const map = readMap(current);
      windowId = map[requestId];
      if (windowId === undefined) return undefined;
      delete map[requestId];
      return map;
    });
    return windowId;
  }

  async present(requestId: string): Promise<void> {
    const created = await openPopupWindow(`${APPROVAL_WINDOW_PATH}?requestId=${encodeURIComponent(requestId)}`);

    const windowId = created?.id;
    if (typeof windowId !== "number") return;
    await updateStored(this.storage, APPROVAL_WINDOWS_KEY, (current) => ({ ...readMap(current), [requestId]: windowId }));
  }

  async dismiss(requestId: string): Promise<void> {
    // Untrack the window first. Otherwise the `onRemoved` this causes is reported as the user closing it.
    const windowId = await this.untrack(requestId);
    if (windowId === undefined) return;
    try {
      await browser.windows.remove(windowId);
    } catch {
    // The user already closed it.
    }
  }

  async focus(requestId: string): Promise<void> {
    const windowId = (await this.loadMap())[requestId];
    if (windowId === undefined) return;
    try {
      await browser.windows.update(windowId, { focused: true, drawAttention: true });
    } catch {
      await this.untrack(requestId);
    }
  }

  // Call this synchronously at worker startup. MV3 sends `onRemoved` to a waking worker only for listeners added in its first turn.
  onDismissed(listener: (requestId: string) => void): () => void {
    this.dismissedListeners.add(listener);
    if (!this.listeningForRemovals) {
      this.listeningForRemovals = true;
      browser.windows.onRemoved.addListener((windowId) => {
        void this.handleWindowRemoved(windowId);
      });
    }
    return () => {
      this.dismissedListeners.delete(listener);
    };
  }

  private async handleWindowRemoved(windowId: number): Promise<void> {
    let requestId: string | undefined;
    await updateStored(this.storage, APPROVAL_WINDOWS_KEY, (current) => {
      const map = readMap(current);
      requestId = Object.entries(map).find(([, id]) => id === windowId)?.[0];
      if (requestId === undefined) return undefined;
      delete map[requestId];
      return map;
    });
    if (requestId === undefined) return;
    for (const listener of this.dismissedListeners) listener(requestId);
  }
}
