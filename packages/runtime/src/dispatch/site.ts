import type { CallerContext } from "@gleam/messaging/src/caller.ts";
import { DEV_SITE_HOSTS, SITE_ORIGIN } from "@gleam/core/src/models/site-origin.ts";
import { SITE_MESSAGES, readSiteMessage, type SiteMessage, type SiteMessageType } from "./methods";

/** Whether Chrome's `sender.origin` for an external message is the Gleam site. */
export function isSiteOrigin(origin: string | undefined, dev: boolean): boolean {
  if (origin === SITE_ORIGIN) return true;
  if (!dev || origin === undefined) return false;
  try {
    const url = new URL(origin);
    return url.protocol === "http:" && url.origin === origin && DEV_SITE_HOSTS.includes(url.hostname);
  } catch {
    return false;
  }
}

export type SiteHandlers = { [T in SiteMessageType]: (message: SiteMessage<T>) => Promise<unknown> };

/** The reply to a message whose `type` isn't in `SITE_MESSAGES`. */
export const UNKNOWN_SITE_MESSAGE = { ok: false } as const;

/** A message reaches its handler only when `caller` is a site caller at the site's origin and the message matches its schema. Otherwise it gets `refused`. */
export async function dispatchSiteMessage(
  message: unknown,
  caller: CallerContext | null,
  handlers: SiteHandlers,
  dev: boolean,
): Promise<unknown> {
  const type = typeof message === "object" && message !== null ? (message as { type?: unknown }).type : undefined;
  if (typeof type !== "string" || !Object.hasOwn(SITE_MESSAGES, type)) return UNKNOWN_SITE_MESSAGE;
  const siteType = type as SiteMessageType;
  if (caller?.tier !== "site" || !isSiteOrigin(caller.origin, dev)) return SITE_MESSAGES[siteType].refused;
  const parsed = readSiteMessage(siteType, message);
  if (!parsed) return SITE_MESSAGES[siteType].refused;
  return (handlers[siteType] as (message: SiteMessage<SiteMessageType>) => Promise<unknown>)(parsed);
}
