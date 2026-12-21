import type { TokenBalance, TokenPrice } from "@gleam/core";
import { localizeAmount } from "../../main-screen/src/formatTokenAmount";
import { displayTicker, formatAtomicAsDisplay, formatWinstonAsAr } from "../../main-screen/src/formatWinston";

export function tickerFor(token: TokenBalance | null): string {
  return token === null ? "AR" : displayTicker(token.ticker);
}

export function formatAmount(atomic: string, token: TokenBalance | null, locale: string): string {
  return localizeAmount(token === null ? formatWinstonAsAr(atomic, 12) : formatAtomicAsDisplay(atomic, token.denomination, token.denomination), locale);
}

export function priceFor(prices: TokenPrice[] | undefined, token: TokenBalance | null): number | undefined {
  const price = prices?.find((entry) => entry.processId === (token === null ? null : token.processId))?.price;
  return typeof price === "number" ? price : undefined;
}
