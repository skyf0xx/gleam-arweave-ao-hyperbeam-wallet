/** A host as Gleam labels a site: without a leading `www.`, which says nothing about who runs the site. */
export function shownHost(host: string): string {
  return host.replace(/^www\./, "");
}

/** The host of a URL or origin as Gleam labels it, or the input itself when it doesn't parse. */
export function hostnameOf(origin: string): string {
  try {
    return shownHost(new URL(origin).hostname);
  } catch {
    return origin;
  }
}
