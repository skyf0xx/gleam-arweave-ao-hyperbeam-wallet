import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Collectible } from "@gleam/core";
import { renderWithPlatform as render } from "../../../app-platform/testing";
import { CollectiblesGallery, resetCollectiblesGalleryForTests } from "./CollectiblesGallery";
import { clearSitePreview } from "./useSitePreview";

const ADDRESS = "a".repeat(43);
const name = (label: string): Collectible => ({ id: `id-${label}`, name: `@${label}`, ticker: "NAME", permawebName: { label } });
const NAMES = ["a", "b", "c", "d"].map(name);
const OG = `<title>Site A</title><meta property="og:image" content="/og.png"><link rel="icon" href="/i.png">`;

let client: QueryClient;
let pages: Record<string, string>;
let fetchImpl: ReturnType<typeof vi.fn>;

beforeEach(() => {
  client = new QueryClient();
  pages = {};
  fetchImpl = vi.fn(async (url: string) => new Response(pages[url] ?? "", { headers: { "content-type": "text/html" } }));
  vi.stubGlobal("fetch", fetchImpl);
});
afterEach(() => {
  cleanup();
  resetCollectiblesGalleryForTests();
  vi.unstubAllGlobals();
});

const gallery = (items: Collectible[]) =>
  render(
    <QueryClientProvider client={client}>
      <CollectiblesGallery items={items} loading={false} previewSource={{ address: ADDRESS, gatewayUrl: "https://arweave.net" }} onOpen={vi.fn()} />
    </QueryClientProvider>,
  );
const stage = () => screen.getByTestId("collectibles-stage");
const fetched = () => fetchImpl.mock.calls.map(([url]) => url);

describe("site previews in the gallery", () => {
  it("shows the page's image in both tiles, with its title under the name", async () => {
    pages["https://a.arweave.net"] = OG;
    gallery([name("a")]);
    await waitFor(() => expect(stage().querySelector("img")?.getAttribute("src")).toBe("https://a.arweave.net/og.png"));
    expect(within(screen.getByRole("listbox")).getByRole("option").querySelector("img")).toBeTruthy();
    expect(screen.getByText("@a")).toBeTruthy();
    expect(screen.getAllByText("Site A")).toHaveLength(1);
  });

  it("falls back to the site icon when the image fails, then to the plain icon", async () => {
    pages["https://a.arweave.net"] = OG;
    gallery([name("a")]);
    await waitFor(() => expect(stage().querySelector("img")).toBeTruthy());
    fireEvent.error(stage().querySelector("img")!);
    const icon = stage().querySelector("img")!;
    expect(icon.getAttribute("src")).toBe("https://a.arweave.net/i.png");
    fireEvent.load(icon);
    expect(stage().querySelector("svg")).toBeNull();
    fireEvent.error(icon);
    expect(stage().querySelector("svg")?.getAttribute("data-kind")).toBe("name");
  });

  it("puts a title with no image in the tile, with hidden characters shown", async () => {
    pages["https://a.arweave.net"] = "<title>Si\u202Ete</title>";
    gallery([name("a")]);
    await waitFor(() => expect(stage().textContent).toContain("<U+202E>"));
  });

  it("reads only the pages of the item on show and its neighbours", async () => {
    gallery(NAMES);
    await waitFor(() => expect(fetched().sort()).toEqual(["https://a.arweave.net", "https://b.arweave.net"]));
    fireEvent.click(screen.getByRole("option", { name: "@c" }));
    await waitFor(() => expect(fetched()).toContain("https://d.arweave.net"));
    expect(fetched()).toHaveLength(4);
  });

  it("drops the preview when the target changes, and waits before reading the page again", async () => {
    pages["https://a.arweave.net"] = OG;
    gallery([name("a")]);
    await waitFor(() => expect(stage().querySelector("img")).toBeTruthy());
    clearSitePreview(client, ADDRESS, "id-a");
    await waitFor(() => expect(stage().querySelector("img")).toBeNull());
    cleanup();

    gallery([name("a")]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    cleanup();

    const later = Date.now() + 31 * 60 * 1000;
    const now = vi.spyOn(Date, "now").mockReturnValue(later);
    gallery([name("a")]);
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(2));
    now.mockRestore();
  });
});
