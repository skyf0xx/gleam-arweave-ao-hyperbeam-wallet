import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { Collectible, Reference } from "@gleam/core";
import { renderWithPlatform as render } from "../../../app-platform/testing";
import { CollectiblesGallery, resetCollectiblesGalleryForTests, sortForGallery } from "./CollectiblesGallery";

afterEach(() => {
  cleanup();
  resetCollectiblesGalleryForTests();
});

let next = 0;
const piece = (name: string, contentType?: string): Collectible => ({
  id: `id-${next++}`,
  name,
  ticker: "ASSET",
  ...(contentType ? { contentType } : {}),
});
const name = (label: string): Collectible => ({ id: `id-${next++}`, name: `@${label}`, ticker: "NAME", permawebName: { label } });

describe("sortForGallery", () => {
  it("groups by kind, then A–Z with numbers in order, names last by label", () => {
    const items = [
      name("zy"),
      piece("Readme", "application/pdf"),
      piece("Frog #10", "image/png"),
      piece("Clip", "video/mp4"),
      piece("blob"),
      piece("frog #2", "image/png"),
      name("Alpha"),
      piece("Song", "audio/mpeg"),
      piece("Site", "text/html"),
    ];
    expect(sortForGallery(items).map((item) => item.name)).toEqual([
      "frog #2",
      "Frog #10",
      "Clip",
      "Song",
      "Site",
      "Readme",
      "blob",
      "@Alpha",
      "@zy",
    ]);
  });
});

describe("CollectiblesGallery grouping", () => {
  it("leaves a wider gap only where one kind ends and the next begins", () => {
    render(
      <CollectiblesGallery previewSource={{ address: "a".repeat(43), gatewayUrl: undefined }}
        items={[name("zy"), piece("B", "image/png"), piece("A", "image/png"), name("abc")]}
        loading={false}
        onOpen={vi.fn()}
      />,
    );
    const thumbs = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(thumbs.map((thumb) => thumb.getAttribute("aria-label"))).toEqual(["A", "B", "@abc", "@zy"]);
    expect(thumbs.map((thumb) => thumb.className.includes("ml-3"))).toEqual([false, false, true, false]);
  });
});

describe("CollectiblesGallery references", () => {
  const HOSTED: Reference = { id: "H".repeat(43), offsetName: "393451572864k.arweave.net" };
  const BARE: Reference = { id: "B".repeat(43) };

  it("shows each reference after the names, as a link icon named by its link", () => {
    render(<CollectiblesGallery previewSource={{ address: "a".repeat(43), gatewayUrl: undefined }} items={[name("zy"), piece("A", "image/png")]} references={[HOSTED]} loading={false} onOpen={vi.fn()} />);
    const thumbs = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(thumbs.map((thumb) => thumb.getAttribute("aria-label"))).toEqual(["A", "@zy", "393451572864k.arweave.net"]);
    expect(thumbs[2]!.className).toContain("ml-3");
    expect(thumbs[2]!.querySelector("svg")!.getAttribute("data-kind")).toBe("reference");
  });

  it("names a reference with no link by its id, and opens it as a reference", () => {
    const onOpen = vi.fn();
    render(<CollectiblesGallery previewSource={{ address: "a".repeat(43), gatewayUrl: undefined }} items={[]} references={[BARE]} loading={false} onOpen={onOpen} />);
    expect(screen.getByText(BARE.id, { selector: "p" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: BARE.id }));
    expect(onOpen).toHaveBeenCalledWith({ id: BARE.id, name: BARE.id, ticker: "", reference: {} });
  });
});
