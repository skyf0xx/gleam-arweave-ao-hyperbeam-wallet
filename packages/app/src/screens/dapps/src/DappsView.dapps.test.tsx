import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithPlatform as render } from "../../../app-platform/testing";
import { BUILT_IN_SITES } from "../../browser";
import { DappsView } from "./DappsView";

afterEach(() => {
  cleanup();
});

describe("DappsView", () => {
  it("lists every built-in dApp the browser screen lists, each opening in a new tab", () => {
    render(<DappsView onBack={vi.fn()} />);
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([...BUILT_IN_SITES]);
    for (const link of links) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noreferrer");
    }
  });

  it("names each dApp by its name, not its host", () => {
    render(<DappsView onBack={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Gleam Build Factory" })).toBeTruthy();
  });
});
