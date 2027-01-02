import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { StoragePort } from "@gleam/core";
import { APP_LIST_KEY, APP_LIST_MAX_AGE_MS, APP_LIST_URL, AppListHandler } from "./app-list";

function memoryStorage(): StoragePort {
  const data = new Map<string, unknown>();
  return {
    get: async <T>(key: string) => data.get(key) as T | undefined,
    set: async (key: string, value: unknown) => void data.set(key, value),
    remove: async (key: string) => void data.delete(key),
  } as StoragePort;
}

const A = { url: "https://a.example/", name: "A" };
const B = { url: "https://b.example/", name: "B" };
const svg = () => new Response("<svg/>", { headers: { "content-type": "image/svg+xml; charset=utf-8" } });

/** A site that serves `list` at the list URL and an SVG everywhere else. */
function site(list: () => unknown) {
  return vi.fn(async (input: RequestInfo | URL) => (String(input) === APP_LIST_URL ? Response.json(list()) : svg()));
}

function setup(list: () => unknown) {
  const storage = memoryStorage();
  const fetchImpl = site(list);
  let time = 1_000;
  const handler = new AppListHandler({ storage, fetchImpl, now: () => time });
  return { storage, fetchImpl, handler, advance: (ms: number) => (time += ms) };
}

describe("AppListHandler", () => {
  it("reads the list with its icons inline, then answers from the cache", async () => {
    const { handler, fetchImpl } = setup(() => [{ ...A, icon: "app-icons/a.svg", mono: true }]);
    const apps = await handler.getAppList();
    expect(apps).toEqual([{ ...A, mono: true, icon: "data:image/svg+xml;base64,PHN2Zy8+" }]);
    expect(await handler.getAppList()).toEqual(apps);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("answers a day-old cache at once and refreshes behind it", async () => {
    let list = [A];
    const { handler, advance } = setup(() => list);
    await handler.getAppList();
    list = [B];
    advance(APP_LIST_MAX_AGE_MS);
    expect(await handler.getAppList()).toEqual([A]);
    await vi.waitFor(async () => expect(await handler.getAppList()).toEqual([B]));
  });

  it("drops entries that aren't https, and icons from another origin", async () => {
    const { handler, fetchImpl } = setup(() => [
      { url: "http://a.example/", name: "Plain" },
      { url: "javascript:alert(1)", name: "Script" },
      { url: "https://user@a.example/", name: "Userinfo" },
      { url: A.url, name: "  \u202e " },
      { ...B, icon: "https://evil.example/b.svg" },
    ]);
    expect(await handler.getAppList()).toEqual([B]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an error", () => new Response("", { status: 500 })],
    ["not a list", () => Response.json({})],
    ["an empty list", () => Response.json([])],
  ])("keeps the cache when a refresh gets %s", async (_, answer) => {
    const storage = memoryStorage();
    const cached = { fetchedAt: 0, apps: [A] };
    await storage.set(APP_LIST_KEY, cached);
    const fetchImpl = vi.fn(async () => answer());
    const handler = new AppListHandler({ storage, fetchImpl, now: () => APP_LIST_MAX_AGE_MS });
    expect(await handler.getAppList()).toEqual([A]);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalled());
    expect(await storage.get(APP_LIST_KEY)).toEqual(cached);
  });

  it("is empty when nothing is cached and the site can't be reached", async () => {
    const fetchImpl = vi.fn(async () => Promise.reject(new Error("offline")));
    expect(await new AppListHandler({ storage: memoryStorage(), fetchImpl }).getAppList()).toEqual([]);
  });

  it("accepts every entry and icon the site ships", async () => {
    const file = (path: string) => readFileSync(new URL(`../../../../apps/site/${path}`, import.meta.url));
    const fetchImpl = async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname.slice(1);
      const type = path.endsWith(".svg") ? "image/svg+xml" : path.endsWith(".png") ? "image/png" : "application/json";
      return new Response(new Uint8Array(file(path)), { headers: { "content-type": type } });
    };
    const apps = await new AppListHandler({ storage: memoryStorage(), fetchImpl }).getAppList();
    expect(apps).toHaveLength((JSON.parse(file("apps.json").toString()) as unknown[]).length);
    expect(apps.filter((app) => !app.icon)).toEqual([]);
  });
});
