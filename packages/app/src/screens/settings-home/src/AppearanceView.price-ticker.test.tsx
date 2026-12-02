import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import type { PriceTicker, RuntimePort } from "@gleam/core";
import { AppearanceView } from "./AppearanceView";

afterEach(cleanup);

const DISPLAY = { currency: "USD", header: "full", tokenLogos: true, tokenRows: "detailed", headline: "total", balancesHidden: false };

function runtimeWith(ticker: PriceTicker, setPriceTicker = vi.fn()): RuntimePort {
  return {
    send: vi.fn(async ({ type, payload }: { type: string; payload?: unknown }) => {
      if (type === "getDisplaySettings") return DISPLAY;
      if (type === "getPriceTicker") return ticker;
      if (type === "setPriceTicker") return setPriceTicker(payload);
      throw new Error(`Unexpected message type "${type}"`);
    }),
    onMessage: vi.fn(() => () => {}),
  } as unknown as RuntimePort;
}

function renderAppearance(runtime: RuntimePort, priceTicker: boolean) {
  return renderWithPlatform(
    <AppearanceView runtime={runtime} onBack={vi.fn()} onOpenDisplayCurrency={vi.fn()} onOpenLanguage={vi.fn()} onOpenHomeScreen={vi.fn()} />,
    fakeAppPlatform({ runtime, capabilities: { priceTicker } }),
  );
}

describe("AppearanceView price ticker", () => {
  it("offers the four choices, with the saved one selected", async () => {
    renderAppearance(runtimeWith("portfolio"), true);

    const select = await screen.findByLabelText("Price ticker (USD)");
    await waitFor(() => expect((select as HTMLSelectElement).value).toBe("portfolio"));
    expect(Array.from((select as HTMLSelectElement).options).map((option) => option.textContent)).toEqual(["None", "AO", "AR", "Portfolio value"]);
  });

  it("saves a choice", async () => {
    const setPriceTicker = vi.fn();
    renderAppearance(runtimeWith("none", setPriceTicker), true);

    const select = await screen.findByLabelText("Price ticker (USD)");
    await waitFor(() => expect((select as HTMLSelectElement).disabled).toBe(false));
    fireEvent.change(select, { target: { value: "AO" } });

    await waitFor(() => expect(setPriceTicker).toHaveBeenCalledWith({ ticker: "AO" }));
  });

  it("is left out where the shell has no icon to show it on", async () => {
    const runtime = runtimeWith("none");
    renderAppearance(runtime, false);

    await screen.findByText("Language");
    expect(screen.queryByLabelText(/Price ticker/)).toBeNull();
    expect(runtime.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "getPriceTicker" }));
  });
});
