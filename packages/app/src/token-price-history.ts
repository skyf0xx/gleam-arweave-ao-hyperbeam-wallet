import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { DisplayCurrency, PortfolioHistoryRange, RuntimePort, TokenPriceHistory } from "@gleam/core";

const STALE_TIME_MS = 5 * 60 * 1000;

export function tokenPriceHistoryQuery(
  runtime: RuntimePort,
  processId: string | null,
  range: PortfolioHistoryRange,
  currency: DisplayCurrency | undefined,
) {
  return {
    enabled: currency !== undefined,
    queryKey: ["tokenPriceHistory", processId, range, currency] as const,
    queryFn: () =>
      runtime.send<{ processId: string | null; range: PortfolioHistoryRange; currency: DisplayCurrency }, TokenPriceHistory>({
        type: "getTokenPriceHistory",
        payload: { processId, range, currency: currency as DisplayCurrency },
      }),
    staleTime: STALE_TIME_MS,
    retry: 1,
    retryDelay: 0,
  };
}

export function useTokenPriceHistory(
  runtime: RuntimePort,
  processId: string | null,
  range: PortfolioHistoryRange,
  currency: DisplayCurrency | undefined,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const query = tokenPriceHistoryQuery(runtime, processId, range, currency);
  return useQuery({
    ...query,
    enabled: enabled && query.enabled,
    placeholderData: keepPreviousData,
  });
}
