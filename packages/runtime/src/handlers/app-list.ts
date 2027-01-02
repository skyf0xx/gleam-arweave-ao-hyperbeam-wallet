import { z } from "zod";
import type { ListedApp, StoragePort } from "@gleam/core";
import { SITE_URL } from "@gleam/core/src/models/site-origin.ts";
import { bytesToBase64 } from "@gleam/core/src/vault/base64.ts";
import { schemaGuard } from "../schema-guard";
import { isValidSiteIcon } from "./browser-sites";

export const APP_LIST_URL = new URL("apps.json", SITE_URL).toString();
export const APP_LIST_KEY = "local:appList";
export const APP_LIST_MAX_AGE_MS = 24 * 60 * 60_000;
export const MAX_LISTED_APPS = 100;

const name = z
  .string()
  .transform((raw) => raw.replace(/[\p{Cc}\p{Cf}]/gu, "").trim())
  .pipe(z.string().min(1).max(40));

const appUrl = z.string().transform((raw, ctx) => {
  const url = URL.canParse(raw) ? new URL(raw) : null;
  if (url === null || url.protocol !== "https:" || url.username !== "" || url.password !== "") {
    ctx.addIssue({ code: "custom", message: "not an https URL" });
    return z.NEVER;
  }
  return url.href;
});

/** An icon is a file of the list's own site, so a refresh asks no one else. */
function iconUrl(path: string, listUrl: string): string | null {
  if (!URL.canParse(path, listUrl)) return null;
  const url = new URL(path, listUrl);
  return url.origin === new URL(listUrl).origin ? url.href : null;
}

const entrySchema = z.object({
  url: appUrl,
  name,
  icon: z.string().optional().catch(undefined),
  mono: z.boolean().optional().catch(undefined),
});

const cacheSchema = z.object({
  fetchedAt: z.number(),
  apps: z.array(
    z.object({
      url: appUrl,
      name,
      icon: z.string().refine(isValidSiteIcon).optional().catch(undefined),
      mono: z.boolean().optional(),
    }),
  ),
});
type CachedAppList = z.infer<typeof cacheSchema>;
const isCachedAppList = schemaGuard<CachedAppList>(cacheSchema);

export interface AppListHandlerDeps {
  storage: StoragePort;
  url?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export class AppListHandler {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly url: string;
  private refreshing: Promise<ListedApp[]> | null = null;

  constructor(private readonly deps: AppListHandlerDeps) {
    this.fetchImpl = deps.fetchImpl ?? ((input, init) => fetch(input, init));
    this.now = deps.now ?? Date.now;
    this.url = deps.url ?? APP_LIST_URL;
  }

  /**
   * The cached list at once, refreshed behind it when a day old. Only a
   * first read waits for the network. Empty when there is no list yet.
   */
  async getAppList(): Promise<ListedApp[]> {
    const stored = await this.deps.storage.get<unknown>(APP_LIST_KEY);
    const cached = isCachedAppList(stored) ? cacheSchema.parse(stored) : null;
    if (cached === null) return this.refresh([]);
    const age = this.now() - cached.fetchedAt;
    if (age < 0 || age >= APP_LIST_MAX_AGE_MS) void this.refresh(cached.apps);
    return cached.apps;
  }

  private refresh(previous: ListedApp[]): Promise<ListedApp[]> {
    this.refreshing ??= this.fetchList(previous).finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  /** A failed or unreadable read keeps `previous` and leaves the cache as it was. */
  private async fetchList(previous: ListedApp[]): Promise<ListedApp[]> {
    try {
      const response = await this.get(this.url);
      if (!response.ok) return previous;
      const raw: unknown = await response.json();
      if (!Array.isArray(raw)) return previous;
      const entries = raw.slice(0, MAX_LISTED_APPS).flatMap((entry) => {
        const parsed = entrySchema.safeParse(entry);
        return parsed.success ? [parsed.data] : [];
      });
      if (entries.length === 0) return previous;
      const apps = await Promise.all(
        entries.map(async ({ url, name, icon: path, mono }): Promise<ListedApp> => {
          const icon = (path && (await this.fetchIcon(path))) || previous.find((app) => app.url === url)?.icon;
          return { url, name, ...(icon ? { icon } : {}), ...(mono ? { mono } : {}) };
        }),
      );
      // eslint-disable-next-line gleam/no-storage-read-modify-write -- replaces the whole cache with what the site served
      await this.deps.storage.set(APP_LIST_KEY, { fetchedAt: this.now(), apps });
      return apps;
    } catch {
      return previous;
    }
  }

  private async fetchIcon(path: string): Promise<string | null> {
    const url = iconUrl(path, this.url);
    if (url === null) return null;
    try {
      const response = await this.get(url);
      if (!response.ok) return null;
      const type = response.headers.get("content-type")?.split(";")[0]?.trim();
      const icon = `data:${type};base64,${bytesToBase64(new Uint8Array(await response.arrayBuffer()))}`;
      return isValidSiteIcon(icon) ? icon : null;
    } catch {
      return null;
    }
  }

  private get(url: string): Promise<Response> {
    return this.fetchImpl(url, { credentials: "omit", cache: "no-cache" });
  }
}
