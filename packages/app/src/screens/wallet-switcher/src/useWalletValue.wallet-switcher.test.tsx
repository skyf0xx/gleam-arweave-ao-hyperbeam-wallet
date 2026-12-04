import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { RuntimePort } from "@gleam/core";
import { useWalletValue } from "./useWalletValue";

const ADDRESS = "Kx7p2mNwR4tL9jH6vD3sF8eQ1cA5bY0abcdefgh";
const HOUR_MS = 60 * 60_000;

/** 2 AR at $10, no AO or other tokens. */
function fakeRuntime() {
  const send = vi.fn(async (message: { type: string }) => {
    if (message.type === "getBalance") return "2000000000000";
    if (message.type === "getTokenBalances") return [];
    if (message.type === "getPendingTransfers") return [];
    if (message.type === "getTokenPrices") return [{ processId: null, price: 10, change24h: null }];
    return undefined;
  });
  return { send, runtime: { send, onMessage: vi.fn(() => () => {}) } as unknown as RuntimePort };
}

function setup(snapshot?: { value: number; balancesReadAt: number }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (snapshot) client.setQueryData(["walletValueSnapshot", ADDRESS, "USD"], snapshot);
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

describe("useWalletValue", () => {
  it("shows another wallet's snapshot at once and doesn't read its balances while the snapshot is under an hour old", async () => {
    const { send, runtime } = fakeRuntime();
    const { wrapper } = setup({ value: 7, balancesReadAt: Date.now() - 10 * 60_000 });

    const { result } = renderHook(() => useWalletValue(runtime, ADDRESS, "USD", false), { wrapper });

    expect(result.current).toBe(7);
    await waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "getTokenPrices" })));
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "getBalance" }));
  });

  it("reads balances again once the snapshot's balances are over an hour old, and saves the new figure", async () => {
    const { send, runtime } = fakeRuntime();
    const { client, wrapper } = setup({ value: 7, balancesReadAt: Date.now() - 2 * HOUR_MS });

    const { result } = renderHook(() => useWalletValue(runtime, ADDRESS, "USD", false), { wrapper });

    expect(result.current).toBe(7);
    await waitFor(() => expect(result.current).toBe(20));
    expect(send).toHaveBeenCalledWith({ type: "getBalance", payload: { address: ADDRESS } });
    await waitFor(() => expect(client.getQueryData<{ value: number }>(["walletValueSnapshot", ADDRESS, "USD"])?.value).toBe(20));
  });

  it("reads the active wallet's balances even with a fresh snapshot", async () => {
    const { send, runtime } = fakeRuntime();
    const { wrapper } = setup({ value: 7, balancesReadAt: Date.now() });

    const { result } = renderHook(() => useWalletValue(runtime, ADDRESS, "USD", true), { wrapper });

    await waitFor(() => expect(result.current).toBe(20));
    expect(send).toHaveBeenCalledWith({ type: "getBalance", payload: { address: ADDRESS } });
  });

  it("shows nothing rather than zero before any figure exists", () => {
    const { runtime } = fakeRuntime();
    const { wrapper } = setup();

    const { result } = renderHook(() => useWalletValue(runtime, ADDRESS, "USD", false), { wrapper });

    expect(result.current).toBeUndefined();
  });
});
