import { useQuery } from "@tanstack/react-query";
import type { DisplayCurrency, RuntimePort, TokenPrice } from "@gleam/core";
import { HOME_READ_STALE_MS, retryWhileFailed } from "../../../query-cache/retry";

/** Not address-scoped (prices aren't wallet-specific), so the query key carries no `address`, unlike `usePortfolioHistory`/`useBalances`. */
export function useTokenPrices(runtime: RuntimePort, currency: DisplayCurrency | undefined) {
  return useQuery({
    enabled: currency !== undefined,
    queryKey: ["tokenPrices", currency] as const,
    queryFn: () =>
      runtime.send<{ currency: DisplayCurrency }, TokenPrice[]>({
        type: "getTokenPrices",
        payload: { currency: currency as DisplayCurrency },
      }),
    staleTime: HOME_READ_STALE_MS,
    refetchInterval: retryWhileFailed,
  });
}

const UNPRICED_RETRY_MS = 2 * 60_000;

/** A separate query from `useTokenPrices` so a slow or down node never holds back the AR and AO prices. */
export function useOrderbookPrices(runtime: RuntimePort, currency: DisplayCurrency | undefined, processIds: string[]) {
  return useQuery({
    enabled: currency !== undefined && processIds.length > 0,
    queryKey: ["orderbookPrices", currency, processIds] as const,
    queryFn: async () => {
      const prices = await runtime.send<{ currency: DisplayCurrency; processIds: string[] }, TokenPrice[]>({
        type: "getTokenPrices",
        payload: { currency: currency as DisplayCurrency, processIds },
      });
      return prices.filter((entry) => entry.processId !== null && processIds.includes(entry.processId));
    },
    refetchInterval: (query) => (query.state.data !== undefined && query.state.data.length < processIds.length ? UNPRICED_RETRY_MS : false),
  });
}
