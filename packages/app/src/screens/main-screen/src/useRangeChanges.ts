import { useQueries } from "@tanstack/react-query";
import { DEFAULT_TOKEN_REGISTRY } from "@gleam/core";
import type { DisplayCurrency, PortfolioHistoryRange, PortfolioHistoryPoint, RuntimePort, TokenPrice } from "@gleam/core";
import { tokenPriceHistoryQuery } from "../../../token-price-history";
import { changeFor } from "./tokenRows";

const LISTED = DEFAULT_TOKEN_REGISTRY.filter((token) => token.priceSource !== null);

function seriesChange(series: PortfolioHistoryPoint[]): number | undefined {
  const first = series[0]?.value;
  const last = series[series.length - 1]?.value;
  if (series.length < 2 || first === undefined || last === undefined || first <= 0) return undefined;
  return last / first - 1;
}

/**
 * Each token row's price change over the range the chart shows, so the rows
 * and the total above them cover the same period. On 24H that is the spot
 * read's own move. On a longer range only a token with a market listing has
 * a history; an orderbook-priced token shows no change rather than its 24h one.
 */
export function useRangeChanges(
  runtime: RuntimePort,
  range: PortfolioHistoryRange,
  currency: DisplayCurrency | undefined,
  prices: TokenPrice[] | undefined,
): (processId: string | null) => number | undefined {
  const histories = useQueries({
    queries: LISTED.map((token) => ({
      ...tokenPriceHistoryQuery(runtime, token.processId, range, currency),
      enabled: range !== "24H" && currency !== undefined,
    })),
  });
  if (range === "24H") return (processId) => changeFor(prices, processId);
  return (processId) => {
    const index = LISTED.findIndex((token) => token.processId === processId);
    const series = histories[index]?.data?.series;
    return series ? seriesChange(series) : undefined;
  };
}
