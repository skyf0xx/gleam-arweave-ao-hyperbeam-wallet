export type PriceTicker = "none" | "AO" | "AR" | "portfolio";

export const DEFAULT_PRICE_TICKER: PriceTicker = "none";

export function isPriceTicker(value: unknown): value is PriceTicker {
  return value === "none" || value === "AO" || value === "AR" || value === "portfolio";
}
