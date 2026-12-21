import type { BrowseLinkPort } from "@gleam/app/src/app-platform/types.ts";

const LINK_ORIGIN = "https://open.gleamwallet.app";
const MAX_LINK_LENGTH = 4096;

/**
 * Anyone can write a browse link. Every link is checked. It must have one
 * `url` parameter and no fragment. The page must be plain https with no credentials.
 */
export function parseBrowseLink(url: unknown): string | null {
  if (typeof url !== "string" || url.length > MAX_LINK_LENGTH) return null;
  let link: URL;
  let page: URL;
  try {
    link = new URL(url);
    if (link.origin !== LINK_ORIGIN || link.pathname !== "/browse" || link.hash !== "") return null;
    if (link.username !== "" || link.password !== "") return null;
    const keys = [...link.searchParams.keys()];
    if (keys.length !== 1 || keys[0] !== "url") return null;
    page = new URL(link.searchParams.get("url") ?? "");
  } catch {
    return null;
  }
  if (page.protocol !== "https:" || page.hostname === "" || page.username !== "" || page.password !== "") return null;
  return page.href;
}

/** A link that arrives before any subscriber waits for the first one. A newer link replaces it. */
export function createBrowseLinks(): BrowseLinkPort & { open(url: string): void } {
  let waiting: string | null = null;
  const listeners = new Set<(url: string) => void>();
  return {
    open(url) {
      if (listeners.size === 0) {
        waiting = url;
        return;
      }
      for (const listener of listeners) listener(url);
    },
    subscribe(onOpen) {
      listeners.add(onOpen);
      if (waiting !== null) {
        const url = waiting;
        waiting = null;
        onOpen(url);
      }
      return () => listeners.delete(onOpen);
    },
  };
}
