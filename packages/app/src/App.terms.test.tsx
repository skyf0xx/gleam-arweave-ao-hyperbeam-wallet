import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import type { RuntimePort, WalletState } from "@gleam/core";
import { fakeAppPlatform, renderWithPlatform as render } from "./app-platform/testing";
import App from "./App";

afterEach(() => {
  cleanup();
});

const locked = {
  wallets: [{ id: "w1", address: "addr", name: "Main", method: "jwk", publicKey: "pk", createdAt: 0, updatedAt: 0, backupConfirmedAt: null }],
  activeWalletId: "w1",
  session: null,
} as unknown as WalletState;

function runtimeWith(termsAccepted: boolean) {
  const send = vi.fn(async ({ type }: { type: string }) => {
    if (type === "getState") return locked;
    if (type === "getThemePreference") return { theme: "light" };
    if (type === "getTermsAccepted") return termsAccepted;
    return null;
  });
  return { send, runtime: { send, onMessage: () => () => {} } as unknown as RuntimePort };
}

async function mount(runtime: RuntimePort) {
  await act(async () => {
    render(<App layout="phone" />, fakeAppPlatform({ runtime }));
  });
}

describe("App terms gate", () => {
  it("asks a device without a current agreement before anything else", async () => {
    const { send, runtime } = runtimeWith(false);
    await mount(runtime);

    expect(screen.getByRole("heading", { name: "Before you continue" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Terms of Use" }).getAttribute("href")).toBe(
      "https://gleamwallet.app/terms.html?v=1",
    );
    expect(screen.getByRole("link", { name: "Privacy Policy" }).getAttribute("href")).toBe(
      "https://gleamwallet.app/privacy.html",
    );
    const agree = screen.getByRole("button", { name: "Agree and continue" });
    expect(agree).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(agree).toHaveProperty("disabled", false);
    await act(async () => {
      fireEvent.click(agree);
    });

    expect(send).toHaveBeenCalledWith({ type: "acceptTerms", payload: undefined });
    expect(screen.queryByRole("heading", { name: "Before you continue" })).toBeNull();
  });

  it("skips the gate once the device has agreed", async () => {
    const { runtime } = runtimeWith(true);
    await mount(runtime);
    expect(screen.queryByRole("heading", { name: "Before you continue" })).toBeNull();
  });
});
