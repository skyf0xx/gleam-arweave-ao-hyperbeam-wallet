import * as Comlink from "comlink";
import type { ApprovalPresenterPort } from "@gleam/core";
import { exposeMethods } from "./comlink-guard";

export const APPROVAL_SHEET_REQUEST = "gleam:approval-sheet";

export interface SheetControls {
  show(requestId: string): Promise<void>;
  hide(requestId: string): Promise<void>;
}

// Uses two channels. Each comlink endpoint serves one direction. The worker calls the sheet on one channel. The sheet reports dismissals on the other.
export function createWorkerApprovalPresenter(scope: { postMessage(message: unknown, transfer: Transferable[]): void }): ApprovalPresenterPort {
  const controls = new MessageChannel();
  const dismissals = new MessageChannel();
  scope.postMessage({ type: APPROVAL_SHEET_REQUEST, controls: controls.port2, dismissals: dismissals.port2 }, [
    controls.port2,
    dismissals.port2,
  ]);
  const sheet = Comlink.wrap<SheetControls>(controls.port1);

  const listeners = new Set<(requestId: string) => void>();
  exposeMethods(
    {
      async dismissed(requestId: unknown) {
        if (typeof requestId !== "string") return;
        for (const listener of listeners) listener(requestId);
      },
    },
    ["dismissed"],
    dismissals.port1,
  );

  return {
    present: (requestId) => sheet.show(requestId),
    // The sheet is already in front of the user.
    focus: async () => {},
    dismiss: (requestId) => sheet.hide(requestId),
    onDismissed(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
