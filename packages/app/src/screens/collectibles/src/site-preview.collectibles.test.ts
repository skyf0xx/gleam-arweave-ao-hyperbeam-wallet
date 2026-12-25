import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSitePreview, parseSitePreview } from "./site-preview";

const PAGE = "https://zy.gateway.example/";
const GATEWAY = "https://gateway.example";
const parse = (head: string) => parseSitePreview(`<html><head>${head}</head><body></body></html>`, PAGE, GATEWAY);

afterEach(() => vi.unstubAllGlobals());

describe("parseSitePreview", () => {
  it("reads the image, icon and title, resolving relative links", () => {
    expect(
      parse(`<title>Page</title><meta property="og:title" content=" My \n site "><meta property="og:image" content="/og.png"><link rel="shortcut icon" href="favicon.svg">`),
    ).toEqual({ imageUrl: `${PAGE}og.png`, iconUrl: `${PAGE}favicon.svg`, title: "My site" });
  });

  it.each([
    "https://tracker.example/a.png",
    "http://gateway.example/a.png",
    "https://evilgateway.example/a.png",
    "https://arweave.net.evil.example/a.png",
    "https://arweave.net@evil.example/a.png",
    "data:image/svg+xml,<svg/>",
    "javascript:alert(1)",
    "https://[",
  ])("drops an image or icon at %s", (url) => {
    expect(parse(`<title>T</title><meta property="og:image" content="${url}"><link rel="icon" href="${url}">`)).toEqual({ title: "T" });
  });

  it("accepts arweave.net and its subdomains beside the gateway", () => {
    expect(parse(`<meta property="og:image" content="https://abc.arweave.net/x">`)).toEqual({ imageUrl: "https://abc.arweave.net/x" });
  });

  it("falls through to the next image when the first isn't allowed", () => {
    expect(parse(`<meta property="og:image" content="https://t.example/a"><meta name="twitter:image" content="/b.png">`)).toEqual({ imageUrl: `${PAGE}b.png` });
  });

  it("has nothing for an unset name's page or an empty one, and caps a title", () => {
    expect(parse(`<title>ArNS - Arweave Name System</title><link rel="icon" href="https://arweave.net/x">`)).toBeNull();
    expect(parse("")).toBeNull();
    expect(parse(`<title>${"a".repeat(500)}</title>`)?.title).toHaveLength(120);
  });
});

describe("fetchSitePreview", () => {
  const reply = (body: BodyInit | null, type: string, status = 200) => {
    const fetchImpl = vi.fn(async () => new Response(body, { status, headers: { "content-type": type } }));
    vi.stubGlobal("fetch", fetchImpl);
    return fetchImpl;
  };

  it("uses the page itself when it is an image or a video", async () => {
    reply("x", "image/png");
    await expect(fetchSitePreview(PAGE, GATEWAY)).resolves.toEqual({ imageUrl: PAGE });
    reply("x", "video/mp4");
    await expect(fetchSitePreview(PAGE, GATEWAY)).resolves.toEqual({ videoUrl: PAGE });
  });

  it("reads a page without credentials, a referrer or redirects", async () => {
    const fetchImpl = reply("<title>Hi</title>", "text/html; charset=utf-8");
    await expect(fetchSitePreview(PAGE, GATEWAY)).resolves.toEqual({ title: "Hi" });
    expect(fetchImpl).toHaveBeenCalledWith(PAGE, expect.objectContaining({ credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" }));
  });

  it("has nothing for other types or an oversized page, and throws on a failed read", async () => {
    reply("{}", "application/json");
    await expect(fetchSitePreview(PAGE, GATEWAY)).resolves.toBeNull();
    reply(`<title>Big</title>${"x".repeat(2 * 1024 * 1024)}`, "text/html");
    await expect(fetchSitePreview(PAGE, GATEWAY)).resolves.toBeNull();
    reply("<title>500 - Oops.</title>", "text/html", 500);
    await expect(fetchSitePreview(PAGE, GATEWAY)).rejects.toThrow("HTTP 500");
  });
});
