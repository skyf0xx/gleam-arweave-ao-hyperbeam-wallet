import { useQuery } from "@tanstack/react-query";
import { FAILED_READ_RETRY_MS } from "../../../query-cache/retry";
import type { DisplayCurrency, PortfolioHistory, PortfolioHistoryRange, PortfolioScope, RuntimePort } from "@gleam/core";

/**
 * The query key leads with `address` so the cache stays disjoint per wallet even if another
 * surface switches the active one, matching `walletQueryKeys`'s pattern (kept local to this
 * file rather than added to that module); `range`, `scope` and `currency` are part of it too,
 * so each range tab keeps its own cached response and switching back to one shows it instantly.
 */
const PORTFOLIO_HISTORY_STALE_TIME_MS = 5 * 60 * 1000;

export function usePortfolioHistory(
  runtime: RuntimePort,
  address: string,
  range: PortfolioHistoryRange,
  scope: PortfolioScope,
  currency: DisplayCurrency | undefined,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    enabled: enabled && currency !== undefined,
    queryKey: [address, "portfolioHistory", range, scope, currency] as const,
    queryFn: () =>
      runtime.send<{ range: PortfolioHistoryRange; address: string; scope: PortfolioScope; currency: DisplayCurrency }, PortfolioHistory>({
        type: "getPortfolioHistory",
        payload: { range, address, scope, currency: currency as DisplayCurrency },
      }),
    staleTime: PORTFOLIO_HISTORY_STALE_TIME_MS,
    // One immediate retry, then the slower interval below, rather than the
    // default `retry: 3` backoff stalling one range for several seconds.
    retry: 1,
    retryDelay: 0,
    // An empty series is the read's own "both price sources failed", so it retries like an error.
    refetchInterval: (query) =>
      query.state.status === "error" || query.state.data?.series.length === 0 ? FAILED_READ_RETRY_MS : false,
  });
}
