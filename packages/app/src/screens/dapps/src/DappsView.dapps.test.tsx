import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import type { RuntimePort } from "@gleam/core";
import { LISTED_APPS } from "../../browser/src/listed-apps.testing";
import { DappsView } from "./DappsView";

afterEach(() => {
  cleanup();
});

function render() {
  const runtime = { send: async () => LISTED_APPS, onMessage: () => () => {} } as unknown as RuntimePort;
  renderWithPlatform(<DappsView onBack={vi.fn()} />, fakeAppPlatform({ runtime }));
}

describe("DappsView", () => {
  it("lists every dApp alphabetically, each opening in a new tab", async () => {
    render();
    await screen.findByRole("link", { name: "Bazar" });
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["AAO", "BBazar", "3Gleam Build Factory"]);
    for (const link of links) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noreferrer");
    }
  });

  it("lists arweave.net alone until a list has been read", () => {
    renderWithPlatform(<DappsView onBack={vi.fn()} />);
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["https://arweave.net/"]);
  });
});
