import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { RuntimePort } from "@gleam/core";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import { ConnectedNotice } from "./ConnectedNotice";

afterEach(() => {
  cleanup();
});

const ORIGIN = "https://dapp.example";

function setup(stop: () => Promise<unknown> = async () => undefined) {
  const send = vi.fn(async ({ type }: { type: string }) => {
    if (type === "getThemePreference") return { theme: "light" };
    if (type === "stopGleamOnSite") return stop();
    throw new Error(`Unexpected message type "${type}"`);
  });
  const runtime: RuntimePort = { send: send as unknown as RuntimePort["send"], onMessage: vi.fn(() => () => {}) };
  const onClose = vi.fn();
  renderWithPlatform(<ConnectedNotice origin={ORIGIN} favIconUrl={null} onClose={onClose} />, fakeAppPlatform({ runtime }));
  return { send, onClose };
}

describe("ConnectedNotice", () => {
  it("says the site connected Gleam, and Continue only closes", async () => {
    const { send, onClose } = setup();
    expect(await screen.findByText("Connected with Gleam")).toBeTruthy();
    expect(screen.getByText("You chose Gleam for dapp.example, so its wallet buttons connect Gleam.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "stopGleamOnSite" }));
  });

  it("stops Gleam on the site, then closes, on Disconnect", async () => {
    const { send, onClose } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(send).toHaveBeenCalledWith({ type: "stopGleamOnSite", payload: { origin: ORIGIN } });
  });

  it("stays open and says why when disconnecting fails", async () => {
    const { onClose } = setup(async () => {
      throw new Error("Wallet is locked");
    });
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Wallet is locked")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});
