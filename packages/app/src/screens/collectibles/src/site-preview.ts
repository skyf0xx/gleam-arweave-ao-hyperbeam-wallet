import { readTextCapped, withRequestTimeout } from "@gleam/core/src/models/http.ts";

/** What a name's or reference's page offers for its tile. The page's author wrote all of it. */
export interface SitePreview {
  imageUrl?: string;
  videoUrl?: string;
  iconUrl?: string;
  title?: string;
}

const MAX_PAGE_BYTES = 2 * 1024 * 1024;
/** Gateways can take over 15 seconds to resolve a name, and the plain tile shows meanwhile. */
const PAGE_TIMEOUT_MS = 30_000;
const MAX_URL_LENGTH = 2048;
const MAX_TITLE_LENGTH = 120;
const REFERENCE_GATEWAY_HOST = "arweave.net";
/** The page a gateway serves for a name that points to nothing yet. */
const UNSET_NAME_TITLE = "ArNS - Arweave Name System";

/**
 * A page can name an image on any server, and loading it would show that
 * server the wallet owner's IP address. Only the gateway in use and
 * arweave.net, which already see it, pass.
 */
function trustedUrl(raw: string | null | undefined, pageUrl: string, gatewayUrl: string): string | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const url = new URL(raw.trim(), pageUrl);
    const trusted = [REFERENCE_GATEWAY_HOST, new URL(gatewayUrl).hostname].some(
      (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
    );
    return url.protocol === "https:" && trusted && url.href.length <= MAX_URL_LENGTH ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function cleanTitle(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LENGTH);
}

export function parseSitePreview(html: string, pageUrl: string, gatewayUrl: string): SitePreview | null {
  // A parsed document runs no scripts and loads nothing.
  const page = new DOMParser().parseFromString(html, "text/html");
  const pageTitle = cleanTitle(page.querySelector("head > title")?.textContent);
  if (pageTitle === UNSET_NAME_TITLE) return null;

  const firstTrusted = (selector: string, attribute: string) => {
    for (const element of Array.from(page.querySelectorAll(selector))) {
      const url = trustedUrl(element.getAttribute(attribute), pageUrl, gatewayUrl);
      if (url) return url;
    }
    return undefined;
  };
  const imageUrl = firstTrusted('meta[property="og:image"], meta[name="og:image"], meta[name="twitter:image"]', "content");
  const iconUrl = firstTrusted('link[rel~="apple-touch-icon" i]', "href") ?? firstTrusted('link[rel~="icon" i]', "href");
  const title = cleanTitle(page.querySelector('meta[property="og:title"]')?.getAttribute("content")) || pageTitle;
  if (!imageUrl && !iconUrl && !title) return null;
  return { ...(imageUrl ? { imageUrl } : {}), ...(iconUrl ? { iconUrl } : {}), ...(title ? { title } : {}) };
}

/** Null when the page has nothing to show. Throws when it can't be read, so a cached preview outlives an outage. */
export async function fetchSitePreview(siteUrl: string, gatewayUrl: string): Promise<SitePreview | null> {
  const response = await withRequestTimeout(fetch, PAGE_TIMEOUT_MS)(siteUrl, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    // These hosts serve their page directly. A redirect could lead to any server.
    redirect: "error",
  });
  const type = (response.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (response.ok && type === "text/html") {
    const html = await readTextCapped(response, MAX_PAGE_BYTES);
    return html === null ? null : parseSitePreview(html, siteUrl, gatewayUrl);
  }
  await response.body?.cancel().catch(() => {});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (type.startsWith("image/")) return { imageUrl: siteUrl };
  if (type.startsWith("video/")) return { videoUrl: siteUrl };
  return null;
}
