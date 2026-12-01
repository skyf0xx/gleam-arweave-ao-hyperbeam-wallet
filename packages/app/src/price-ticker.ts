import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_PRICE_TICKER, type PriceTicker, type RuntimePort } from "@gleam/core";

const PRICE_TICKER_QUERY_KEY = ["priceTicker"] as const;

/** Which price the toolbar icon shows. `ticker` is `undefined` only while the first read is in flight. */
export function usePriceTicker(runtime: RuntimePort, enabled = true) {
  const queryClient = useQueryClient();
  const query = useQuery({
    enabled,
    queryKey: PRICE_TICKER_QUERY_KEY,
    queryFn: () => runtime.send<void, PriceTicker>({ type: "getPriceTicker", payload: undefined }),
    staleTime: Infinity,
  });
  const ticker = query.data ?? (query.isError ? DEFAULT_PRICE_TICKER : undefined);

  /** Applies at once and rolls back if the background refuses the write. */
  const update = async (next: PriceTicker) => {
    const previous = ticker;
    queryClient.setQueryData(PRICE_TICKER_QUERY_KEY, next);
    try {
      await runtime.send<{ ticker: PriceTicker }, void>({ type: "setPriceTicker", payload: { ticker: next } });
    } catch {
      queryClient.setQueryData(PRICE_TICKER_QUERY_KEY, previous);
    }
  };

  return { ticker, update };
}
