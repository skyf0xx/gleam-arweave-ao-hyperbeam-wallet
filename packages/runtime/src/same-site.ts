import { getDomain } from "tldts";

/**
 * Arweave gateways serve unrelated apps as subdomains (ArNS names and
 * sandboxes), and the Public Suffix List doesn't list them, so a host under
 * one is its own site.
 */
const GATEWAY_DOMAINS: ReadonlySet<string> = new Set([
  "arweave.net",
  "arweave.dev",
  "ar.io",
  "ar-io.dev",
  "ar-io.net",
  "permagate.io",
  "g8way.io",
]);

/**
 * The site an origin belongs to: its scheme and registrable domain, as
 * `https://dapp.example` for `https://game.dapp.example`.
 * The Public Suffix List's private section keeps `alice.github.io` and
 * `bob.github.io` apart. An origin with no registrable domain (an IP,
 * `localhost`) or on a gateway is its own site.
 */
function siteOf(origin: string): string {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return origin;
  }
  const domain = getDomain(url.hostname, { allowPrivateDomains: true });
  if (!domain || GATEWAY_DOMAINS.has(domain)) return url.origin;
  return `${url.protocol}//${domain}`;
}

/** Whether two web origins belong to one site (`siteOf`). */
export function sameSite(a: string, b: string): boolean {
  return siteOf(a) === siteOf(b);
}
