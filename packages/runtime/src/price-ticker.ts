import {
  AO_TOKEN,
  AR_TOKEN,
  DEFAULT_PRICE_TICKER,
  formatTickerText,
  isPriceTicker,
  type DisplayCurrency,
  type PortfolioHistory,
  type PriceTicker,
  type StoragePort,
  type TimerPort,
  type TokenPrice,
} from "@gleam/core";
import { dappError } from "./dapp-error";
import { loadDisplaySettings } from "./handlers/lifecycle-settings";

export const PRICE_TICKER_KEY = "local:priceTicker";
export const PRICE_TICKER_ALARM_NAME = "gleam-price-ticker";

const REFRESH_PERIOD_MINUTES = 5;

/** Shows a short text on the wallet's icon. An empty text takes it off. */
export interface PriceTickerPort {
  setText(text: string): Promise<void>;
}

/** The two reads a price needs, which `ReadsHandler` already serves to the main screen. */
export interface PriceTickerReads {
  getTokenPrices(req: { currency: DisplayCurrency }): Promise<TokenPrice[]>;
  getPortfolioHistory(req: { range: "24H"; scope: "all"; currency: DisplayCurrency }): Promise<PortfolioHistory>;
}

/** Reads the same prices the main screen does, so the two agree. With the ticker off it makes no request. */
export class PriceTickerHandler {
  constructor(
    private readonly storage: StoragePort,
    private readonly port: PriceTickerPort,
    private readonly reads: PriceTickerReads,
  ) {}

  async get(): Promise<PriceTicker> {
    const raw = await this.storage.get<unknown>(PRICE_TICKER_KEY);
    return isPriceTicker(raw) ? raw : DEFAULT_PRICE_TICKER;
  }

  async set(req: { ticker: PriceTicker }): Promise<void> {
    if (!isPriceTicker(req.ticker)) throw new Error(dappError("Invalid price ticker."));
    // eslint-disable-next-line gleam/no-storage-read-modify-write -- overwrites the whole value with the validated request, not one computed from the stored one
    await this.storage.set(PRICE_TICKER_KEY, req.ticker);
    await this.refresh();
  }

  /** A price that can't be read leaves the last one up: a stale figure beats a blank icon flickering on every dropped request. */
  async refresh(): Promise<void> {
    try {
      const ticker = await this.get();
      if (ticker === "none") return await this.port.setText("");
      const { currency } = await loadDisplaySettings(this.storage);
      const value = await this.read(ticker, currency);
      if (value !== null) await this.port.setText(formatTickerText(value));
    } catch (error) {
      console.error("Price ticker refresh failed.", error);
    }
  }

  private async read(ticker: Exclude<PriceTicker, "none">, currency: DisplayCurrency): Promise<number | null> {
    if (ticker === "portfolio") {
      const history = await this.reads.getPortfolioHistory({ range: "24H", scope: "all", currency });
      // An empty series means the prices were down, not that the wallets are empty.
      return history.series.length === 0 ? null : history.currentValue;
    }
    const processId = (ticker === "AR" ? AR_TOKEN : AO_TOKEN).processId;
    const prices = await this.reads.getTokenPrices({ currency });
    return prices.find((entry) => entry.processId === processId)?.price ?? null;
  }
}

/** The startup refresh also puts the icon back after a browser restart clears badges. */
export function registerPriceTickerAlarm(handler: PriceTickerHandler, timer: TimerPort): void {
  timer.every(PRICE_TICKER_ALARM_NAME, REFRESH_PERIOD_MINUTES, () => {
    void handler.refresh();
  });
  void handler.refresh();
}
