import { App } from "@capacitor/app";
import type { NoticePort } from "@gleam/app/src/app-platform/types.ts";
import { LINK_NOTICE } from "../worker/link-notice";
import type { PointsLinkOutcome } from "../worker/points-link";
import { parseBrowseLink } from "./browse-link";

/**
 * Passes each OS-opened link to the worker as a raw string. Does not call
 * `getLaunchUrl`. The launch link arrives as `appUrlOpen` once this listener is
 * attached. Reading it too would run it twice. A browse link never reaches the worker.
 */
export function listenForAppLinks(
  openLink: (url: string) => Promise<PointsLinkOutcome>,
  onGate: () => void,
  onBrowse: (pageUrl: string) => void = () => {},
): void {
  void App.addListener("appUrlOpen", ({ url }) => {
    const page = parseBrowseLink(url);
    if (page !== null) {
      onBrowse(page);
      return;
    }
    openLink(url)
      .then((outcome) => {
        if (outcome === "gate") onGate();
      })
      .catch((error: unknown) => console.error("Couldn't open the link.", error));
  });
}

export function createLinkNotices(worker: Pick<Worker, "addEventListener">): NoticePort {
  const listeners = new Set<(message: string) => void>();
  worker.addEventListener("message", (event: MessageEvent<unknown>) => {
    const data = event.data as { type?: unknown; message?: unknown } | null;
    if (data?.type !== LINK_NOTICE || typeof data.message !== "string") return;
    for (const listener of listeners) listener(data.message);
  });
  return {
    subscribe(onNotice) {
      listeners.add(onNotice);
      return () => listeners.delete(onNotice);
    },
  };
}
