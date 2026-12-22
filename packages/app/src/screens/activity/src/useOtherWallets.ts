import { useQuery } from "@tanstack/react-query";
import type { RuntimePort } from "@gleam/core";
import { walletStateQuery } from "./useWalletState";

/** The query refetches on window focus or reconnect, which isn't the user using the wallet, so it doesn't push back auto-lock. */
export function useOtherWallets(runtime: RuntimePort, excludeWalletId: string) {
  return useQuery({
    ...walletStateQuery(runtime),
    select: (state) => state.wallets.filter((wallet) => wallet.id !== excludeWalletId),
  });
}
