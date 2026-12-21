import { useEffect } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DisplayCurrency, RuntimePort, TokenPrice } from "@gleam/core";
import { DEFAULT_AO_TOKEN } from "@gleam/ui";
import { balancesQuery, useBalances, type WalletBalances } from "../../activity";
import { useOrderbookPrices, useTokenPrices } from "../../main-screen/src/useTokenPrices";
import { orderbookHoldingsValue, pricedTokenIds, valueFor } from "../../main-screen/src/tokenRows";
import { formatAtomicAsDisplay, formatWinstonAsAr } from "../../main-screen/src/formatWinston";
import { WALLET_VALUE_SNAPSHOT_KIND } from "../../../query-cache/persistence";

const APPROXIMATE_STALE_MS = 60 * 60_000;

export function useWalletValue(runtime: RuntimePort, address: string, currency: DisplayCurrency | undefined, live: boolean): number | undefined {
  const client = useQueryClient();
  const snapshotKey = [WALLET_VALUE_SNAPSHOT_KIND, address, currency] as const;
  const snapshot = useQuery<ValueSnapshot>({ queryKey: snapshotKey, queryFn: skipToken });
  // Freshness is based on when the balances were last read, not when this snapshot was last written.
  // A price-only update should not make stale balances look fresh.
  const snapshotFresh = snapshot.data !== undefined && Date.now() - snapshot.data.balancesReadAt < APPROXIMATE_STALE_MS;
  const liveBalances = useBalances(runtime, address, live);
  const approximateBalances = useQuery({
    ...balancesQuery(runtime, address),
    enabled: !live && currency !== undefined && !snapshotFresh,
    staleTime: APPROXIMATE_STALE_MS,
    gcTime: APPROXIMATE_STALE_MS,
    refetchOnWindowFocus: false,
  });
  const balancesQueryState = live ? liveBalances : approximateBalances;
  const balances = balancesQueryState.data;
  const balancesReadAt = balancesQueryState.dataUpdatedAt;
  const prices = useTokenPrices(runtime, currency).data;
  const orderbook = useOrderbookPrices(runtime, currency, pricedTokenIds(balances)).data;
  const value = currency === undefined ? undefined : walletValue(balances, prices, orderbook, currency);

  useEffect(() => {
    if (value !== undefined) client.setQueryData<ValueSnapshot>([WALLET_VALUE_SNAPSHOT_KIND, address, currency], { value, balancesReadAt });
  }, [client, address, currency, value, balancesReadAt]);

  return value ?? snapshot.data?.value;
}

interface ValueSnapshot {
  value: number;
  balancesReadAt: number;
}

function walletValue(
  balances: WalletBalances | undefined,
  prices: TokenPrice[] | undefined,
  orderbook: TokenPrice[] | undefined,
  currency: DisplayCurrency,
): number | undefined {
  if (balances === undefined || prices === undefined) return undefined;
  const allPrices = [...prices, ...(orderbook ?? [])];
  const ar = valueFor(allPrices, currency, null, Number(formatWinstonAsAr(balances.arBalance, 12)));
  if (ar === undefined) return undefined;
  const ao = balances.tokenBalances.find((token) => token.processId === DEFAULT_AO_TOKEN.processId);
  const aoValue =
    ao && ao.available !== false
      ? (valueFor(allPrices, currency, ao.processId, Number(formatAtomicAsDisplay(ao.quantity, ao.denomination, ao.denomination)))?.number ?? 0)
      : 0;
  return ar.number + aoValue + orderbookHoldingsValue(balances, allPrices, currency);
}
