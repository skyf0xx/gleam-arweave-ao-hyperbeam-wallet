import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import type { RuntimePort, WalletState, WalletSummary } from "@gleam/core";
import { fakeAppPlatform, renderWithPlatform as render } from "./app-platform/testing";
import type { ConnectivityPort } from "./app-platform/types";
import App from "./App";

afterEach(() => {
  cleanup();
});

const wallet: WalletSummary = {
  id: "w1",
  address: "addr",
  name: "Starlight",
  method: "jwk",
  publicKey: "pk",
  createdAt: 0,
  updatedAt: 0,
  backupConfirmedAt: null,
};

const unlocked = {
  wallets: [wallet],
  activeWalletId: "w1",
  session: { unlockedWalletIds: ["w1"], unlockedAt: 0, lastActivityAt: 0 },
} as unknown as WalletState;

const NETWORK_READS = ["getBalance", "getTokenBalances", "getActivity", "getTokenPrices", "getPortfolioHistory"];

function runtimeFor(airgap: boolean, state: WalletState) {
  const send = vi.fn(async ({ type }: { type: string }) => {
    if (type === "getState") return state;
    if (type === "getAirgapMode") return { enabled: airgap };
    if (type === "getThemePreference") return { theme: "light" };
    if (type === "getLockSettings") return { autoLockTimeout: "1hr" };
    if (type === "getNetworkSettings") return { gatewayUrl: "https://arweave.net" };
    if (type === "getConnectedApps") return [];
    if (type === "getBalance") return "0";
    if (type === "getTokenBalances") return [];
    if (type === "getActivity") return { entries: [], cursor: null };
    return null;
  });
  const runtime: RuntimePort = { send: send as unknown as RuntimePort["send"], onMessage: () => () => {} };
  return { runtime, send };
}

function connectivity(online: boolean): ConnectivityPort {
  return {
    subscribe(onChange) {
      onChange(online);
      return () => {};
    },
  };
}

async function mount(airgap: boolean, { supported = true, online = false, state = unlocked } = {}) {
  const { runtime, send } = runtimeFor(airgap, state);
  await act(async () => {
    render(
      <App layout="phone" />,
      fakeAppPlatform({ runtime, capabilities: { airgapMode: supported }, connectivity: connectivity(online) }),
    );
  });
  return send;
}

const calledTypes = (send: ReturnType<typeof vi.fn>) => send.mock.calls.map(([message]) => (message as { type: string }).type);

describe("Airgap mode", () => {
  it("shows the airgap home and reads nothing from the network", async () => {
    const send = await mount(true);
    expect(await screen.findByRole("heading", { name: "Ready to sign" })).toBeTruthy();
    expect(screen.getByText("Starlight")).toBeTruthy();
    expect(calledTypes(send).filter((type) => NETWORK_READS.includes(type))).toEqual([]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("warns when the OS reports a connection", async () => {
    await mount(true, { online: true });
    expect((await screen.findByRole("alert")).textContent).toContain("This device appears to be online.");
  });

  it("turns off the settings that need the network", async () => {
    await mount(true);
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
    });
    for (const title of ["Network", "Connected apps", "Send us feedback"]) {
      const row = screen.getByRole("button", { name: title });
      expect((row as HTMLButtonElement).disabled).toBe(true);
      expect(row.textContent).toContain("Disabled in Airgap mode");
    }
  });

  it("opens the wallet switcher from the account, and its Add wallet and wallet pages", async () => {
    await mount(true);
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: /^Starlight, address/ }));
    });
    expect(await screen.findByRole("dialog", { name: "Switch wallet" })).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Manage Starlight" }));
    });
    expect(await screen.findByDisplayValue("Starlight")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
    });

    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Add wallet" }));
    });
    expect(await screen.findByRole("button", { name: "Import a wallet" })).toBeTruthy();
    expect(screen.queryByText("Watch an address")).toBeNull();
  });

  it("switches wallets after the device goes offline", async () => {
    const second: WalletSummary = { ...wallet, id: "w2", address: "addr2", name: "Glisten" };
    const send = await mount(true, {
      state: { ...unlocked, wallets: [wallet, second], session: { ...unlocked.session!, unlockedWalletIds: ["w1", "w2"] } },
    });
    // Turning the mode on asks the user to take the phone offline with the app open.
    act(() => onlineManager.setOnline(false));
    try {
      await act(async () => {
        fireEvent.click(await screen.findByRole("button", { name: /^Starlight, address/ }));
      });
      const row = (await screen.findByText("Glisten")).closest("button")!;
      await act(async () => {
        fireEvent.click(row);
      });
      await vi.waitFor(() => expect(calledTypes(send)).toContain("switchWallet"));
      await vi.waitFor(() => expect(row.disabled).toBe(false));
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("is never asked about on a shell without it", async () => {
    const send = await mount(true, { supported: false });
    expect(calledTypes(send)).not.toContain("getAirgapMode");
    expect(screen.queryByRole("heading", { name: "Ready to sign" })).toBeNull();
  });
});
