import { useEffect } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DisplayCurrency, RuntimePort, TokenPrice } from "@gleam/core";
import { DEFAULT_AO_TOKEN } from "@gleam/ui";
import { balancesQuery, useBalances, type WalletBalances } from "../../activity";
import { useOrderbookPrices, useTokenPrices } from "../../main-screen/src/useTokenPrices";
import { orderbookHoldingsValue, pricedTokenIds, valueFor } from "../../main-screen/src/tokenRows";
import { formatAtomicAsDisplay, formatWinstonAsAr } from "../../main-screen/src/formatWinston";
import { WALLET_VALUE_SNAPSHOT_KIND } from "../../../query-cache/persistence";

/** Another wallet's figure is a guide for picking it, so it is read at most this often and never polled. */
const APPROXIMATE_STALE_MS = 60 * 60_000;

/**
 * What one wallet holds in the display currency: AR, AO and the priced
 * tokens the user added, the same parts the main screen's rows add up to.
 * `undefined` until there is a figure, so a card never shows a value it
 * doesn't have as zero.
 *
 * Only the active wallet's balances are `live` (polled like the main
 * screen's). For the others the figure is a guide for picking one: the last
 * value worked out is kept as a snapshot that the stored cache carries
 * across restarts, shown at once, and their balances are read again only
 * when it is over an hour old.
 */
export function useWalletValue(runtime: RuntimePort, address: string, currency: DisplayCurrency | undefined, live: boolean): number | undefined {
  const client = useQueryClient();
  const snapshotKey = [WALLET_VALUE_SNAPSHOT_KIND, address, currency] as const;
  // Written only by the effect below, never fetched.
  const snapshot = useQuery<ValueSnapshot>({ queryKey: snapshotKey, queryFn: skipToken });
  // Aged by when its balances were read, not when it was written: new prices rewrite it without making old balances new.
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
