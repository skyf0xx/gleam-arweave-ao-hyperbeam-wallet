import { describe, expect, it, vi } from "vitest";
import { AO_TOKEN, type PortfolioHistory, type StoragePort, type TimerPort } from "@gleam/core";
import { PRICE_TICKER_KEY, PriceTickerHandler, registerPriceTickerAlarm, type PriceTickerReads } from "./price-ticker";

function createFakeStorage(initial: Record<string, unknown> = {}): StoragePort {
  const store = new Map<string, unknown>(Object.entries(initial));
  return {
    async get<T>(key: string) {
      return store.has(key) ? (store.get(key) as T) : null;
    },
    async set<T>(key: string, value: T) {
      store.set(key, value);
    },
    async setMany(entries: Record<string, unknown>) {
      for (const [key, value] of Object.entries(entries)) store.set(key, value);
    },
    async remove(key: string) {
      store.delete(key);
    },
  } as StoragePort;
}

const DISPLAY = { currency: "USD", header: "full", tokenLogos: true, tokenRows: "detailed", headline: "total", balancesHidden: false };
const HISTORY: PortfolioHistory = { range: "24H", series: [{ timestamp: 1, value: 1 }], currentValue: 1234.5, change: 0, periodLabel: "" };

function setup(initial: Record<string, unknown> = {}, reads: Partial<PriceTickerReads> = {}) {
  const storage = createFakeStorage({ "local:displaySettings": DISPLAY, ...initial });
  const texts: string[] = [];
  const allReads: PriceTickerReads = {
    getTokenPrices: vi.fn(async () => [
      { processId: null, price: 6.789, change24h: null },
      { processId: AO_TOKEN.processId, price: 0.52, change24h: null },
    ]),
    getPortfolioHistory: vi.fn(async () => HISTORY),
    ...reads,
  };
  const handler = new PriceTickerHandler(storage, { setText: async (text) => void texts.push(text) }, allReads);
  return { storage, texts, reads: allReads, handler };
}

describe("PriceTickerHandler", () => {
  it("is off until chosen, and then makes no request", async () => {
    const { handler, texts, reads } = setup();

    expect(await handler.get()).toBe("none");
    await handler.refresh();

    expect(texts).toEqual([""]);
    expect(reads.getTokenPrices).not.toHaveBeenCalled();
    expect(reads.getPortfolioHistory).not.toHaveBeenCalled();
  });

  it("shows AR's price in the display currency", async () => {
    const { handler, texts } = setup({ [PRICE_TICKER_KEY]: "AR" });

    await handler.refresh();

    expect(texts).toEqual(["6.789"]);
  });

  it("shows AO's price", async () => {
    const { handler, texts } = setup({ [PRICE_TICKER_KEY]: "AO" });

    await handler.refresh();

    expect(texts).toEqual([".52"]);
  });

  it("shows the total of every wallet", async () => {
    const { handler, texts, reads } = setup({ [PRICE_TICKER_KEY]: "portfolio" });

    await handler.refresh();

    expect(texts).toEqual(["1235"]);
    expect(reads.getPortfolioHistory).toHaveBeenCalledWith({ range: "24H", scope: "all", currency: "USD" });
  });

  it("saves a choice and shows it at once", async () => {
    const { handler, texts } = setup();

    await handler.set({ ticker: "AR" });

    expect(await handler.get()).toBe("AR");
    expect(texts).toEqual(["6.789"]);
  });

  it("takes the price off when set back to none", async () => {
    const { handler, texts } = setup({ [PRICE_TICKER_KEY]: "AR" });

    await handler.set({ ticker: "none" });

    expect(texts).toEqual([""]);
  });

  it("refuses a choice it doesn't offer", async () => {
    const { handler, storage } = setup();

    await expect(handler.set({ ticker: "BTC" as never })).rejects.toThrow("Invalid price ticker.");
    expect(await storage.get(PRICE_TICKER_KEY)).toBeNull();
  });

  it("leaves the last price up when a price can't be read", async () => {
    const { handler, texts } = setup(
      { [PRICE_TICKER_KEY]: "portfolio" },
      { getPortfolioHistory: vi.fn(async () => ({ ...HISTORY, series: [], currentValue: 0 })) },
    );

    await handler.refresh();

    expect(texts).toEqual([]);
  });

  it("does not throw when a read fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { handler, texts } = setup({ [PRICE_TICKER_KEY]: "AR" }, { getTokenPrices: vi.fn(async () => Promise.reject(new Error("offline"))) });

    await expect(handler.refresh()).resolves.toBeUndefined();

    expect(texts).toEqual([]);
    error.mockRestore();
  });

  it("refreshes on a timer and at startup", async () => {
    const { handler, texts } = setup({ [PRICE_TICKER_KEY]: "AR" });
    const timer: TimerPort = { every: vi.fn() };

    registerPriceTickerAlarm(handler, timer);
    await vi.waitFor(() => expect(texts).toEqual(["6.789"]));

    expect(timer.every).toHaveBeenCalledWith("gleam-price-ticker", 5, expect.any(Function));
  });
});
