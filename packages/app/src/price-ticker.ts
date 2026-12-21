import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_PRICE_TICKER, type PriceTicker, type RuntimePort } from "@gleam/core";

const PRICE_TICKER_QUERY_KEY = ["priceTicker"] as const;

export function usePriceTicker(runtime: RuntimePort, enabled = true) {
  const queryClient = useQueryClient();
  const query = useQuery({
    enabled,
    queryKey: PRICE_TICKER_QUERY_KEY,
    queryFn: () => runtime.send<void, PriceTicker>({ type: "getPriceTicker", payload: undefined }),
    staleTime: Infinity,
  });
  const ticker = query.data ?? (query.isError ? DEFAULT_PRICE_TICKER : undefined);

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
