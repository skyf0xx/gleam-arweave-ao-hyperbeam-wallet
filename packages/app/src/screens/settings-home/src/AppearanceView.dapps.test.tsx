import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import type { RuntimePort } from "@gleam/core";
import { setDappsShown } from "../../../dapps-shown";
import { AppearanceView } from "./AppearanceView";

afterEach(() => {
  cleanup();
  setDappsShown(true);
});

const DISPLAY = { currency: "USD", header: "full", tokenLogos: true, tokenRows: "detailed", headline: "total", balancesHidden: false };

const runtime = {
  send: vi.fn(async ({ type }: { type: string }) => {
    if (type === "getDisplaySettings") return DISPLAY;
    throw new Error(`Unexpected message type "${type}"`);
  }),
  onMessage: vi.fn(() => () => {}),
} as unknown as RuntimePort;

describe("AppearanceView dApps list", () => {
  it("is on by default and turns off with a tap", () => {
    renderWithPlatform(
      <AppearanceView runtime={runtime} onBack={vi.fn()} onOpenDisplayCurrency={vi.fn()} onOpenLanguage={vi.fn()} onOpenHomeScreen={vi.fn()} />,
      fakeAppPlatform({ runtime, capabilities: { priceTicker: false } }),
    );
    const toggle = screen.getByRole("menuitemcheckbox", { name: "Show dApps list" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });
});
