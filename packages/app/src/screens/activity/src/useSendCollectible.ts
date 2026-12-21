import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Collectible, CollectibleSendRequest, RuntimePort } from "@gleam/core";
import { walletQueryKeys } from "./queryKeys";

/** The background also drops it from its own cache, so the refetch this triggers doesn't bring it back before the asset process reads the transaction. */
export function useSendCollectible(runtime: RuntimePort, address: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: CollectibleSendRequest) =>
      runtime.send<CollectibleSendRequest, { txId: string }>({ type: "sendCollectible", payload: variables }),
    onSuccess: (_result, variables) => {
      queryClient.setQueryData<Collectible[]>(walletQueryKeys.collectibles(address), (current) =>
        current?.filter((collectible) => collectible.id !== variables.collectible.id),
      );
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.collectibles(address) });
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.balances(address) });
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.activity(address) });
    },
  });
}
