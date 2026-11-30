import { describe, expect, it, vi } from "vitest";
import type { ConnectionStatus, NetworkPlugin } from "@capacitor/network";
import { createConnectivity } from "./connectivity";

function fakePlugin(connected: boolean) {
  let listener: ((status: ConnectionStatus) => void) | null = null;
  const remove = vi.fn(async () => {
    listener = null;
  });
  const plugin = {
    getStatus: vi.fn(async (): Promise<ConnectionStatus> => ({ connected, connectionType: connected ? "wifi" : "none" })),
    addListener: vi.fn(async (_event: string, next: (status: ConnectionStatus) => void) => {
      listener = next;
      return { remove };
    }),
  } as unknown as NetworkPlugin;
  return { plugin, remove, change: (status: ConnectionStatus) => listener?.(status) };
}

describe("createConnectivity", () => {
  it("reports the current state, then each change", async () => {
    const { plugin, change } = fakePlugin(true);
    const seen: boolean[] = [];
    createConnectivity(plugin).subscribe((online) => seen.push(online));
    await vi.waitFor(() => expect(seen).toEqual([true]));
    change({ connected: false, connectionType: "none" });
    expect(seen).toEqual([true, false]);
  });

  it("stops reporting and removes its listener once unsubscribed", async () => {
    const { plugin, remove, change } = fakePlugin(false);
    const seen: boolean[] = [];
    const unsubscribe = createConnectivity(plugin).subscribe((online) => seen.push(online));
    await vi.waitFor(() => expect(seen).toEqual([false]));
    unsubscribe();
    change({ connected: true, connectionType: "wifi" });
    expect(seen).toEqual([false]);
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce());
  });

  it("reads as offline where the plugin can't answer", async () => {
    const plugin = {
      getStatus: vi.fn(async () => {
        throw new Error("Not implemented on web.");
      }),
      addListener: vi.fn(async () => {
        throw new Error("Not implemented on web.");
      }),
    } as unknown as NetworkPlugin;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const seen: boolean[] = [];
    createConnectivity(plugin).subscribe((online) => seen.push(online));
    await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(2));
    expect(seen).toEqual([]);
    error.mockRestore();
  });
});
