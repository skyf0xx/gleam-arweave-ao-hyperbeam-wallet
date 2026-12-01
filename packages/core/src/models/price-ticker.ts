/** What the extension's toolbar icon shows beside the logo: one token's price, the total of every wallet, or nothing. */
export type PriceTicker = "none" | "AO" | "AR" | "portfolio";

export const DEFAULT_PRICE_TICKER: PriceTicker = "none";

export function isPriceTicker(value: unknown): value is PriceTicker {
  return value === "none" || value === "AO" || value === "AR" || value === "portfolio";
}
