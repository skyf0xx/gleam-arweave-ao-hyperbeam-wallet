import { httpOrigin } from "@gleam/core/src/models/site-origin.ts";
import type { CallerContext } from "@gleam/messaging/src/caller.ts";

export interface MessageSenderLike {
  url?: string;
  origin?: string;
  frameId?: number;
  tab?: { id?: number; url?: string };
}

// Content scripts report the page's URL. A page can never pass this check.
export function isExtensionPageSender(sender: MessageSenderLike | undefined, extensionBaseUrl: string): boolean {
  return typeof sender?.url === "string" && sender.url.startsWith(extensionBaseUrl);
}

// Takes the origin from `sender.origin`. A sandboxed page has an opaque origin. It must not act as its URL's site.
export function contentScriptOrigin(sender: MessageSenderLike | undefined, extensionBaseUrl: string): string | null {
  if (!sender?.tab || typeof sender.url !== "string") return null;
  if (isExtensionPageSender(sender, extensionBaseUrl)) return null;
  if (sender.frameId !== undefined && sender.frameId !== 0) return null;

  const urlOrigin = httpOrigin(sender.url);
  if (urlOrigin === null) return null;

  if (sender.origin !== undefined && sender.origin !== urlOrigin) return null;
  return urlOrigin;
}

export function callerContext(sender: MessageSenderLike | undefined, extensionBaseUrl: string): CallerContext | null {
  if (isExtensionPageSender(sender, extensionBaseUrl)) return { tier: "extension" };
  const origin = contentScriptOrigin(sender, extensionBaseUrl);
  if (!origin) return null;
  return { tier: "contentScript", origin, tabId: sender?.tab?.id };
}

export function externalCallerContext(sender: MessageSenderLike | undefined): CallerContext | null {
  return typeof sender?.origin === "string" ? { tier: "site", origin: sender.origin } : null;
}
