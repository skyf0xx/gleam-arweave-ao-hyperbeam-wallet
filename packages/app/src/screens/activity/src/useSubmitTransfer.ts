import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { RuntimePort } from "@gleam/core";
import { walletQueryKeys } from "./queryKeys";

export interface SubmitTransferVariables {
  walletId: string;
  recipient: string;
  token: string | null;
  amount: string;
  fee: string | null;
}

export interface SubmitTransferResult {
  txId: string;
}

/** `address` is the sender's own address, not the recipient. */
export function useSubmitTransfer(runtime: RuntimePort, address: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: SubmitTransferVariables) =>
      runtime.send<SubmitTransferVariables, SubmitTransferResult>({
        type: "submitTransfer",
        payload: variables,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.balances(address) });
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.activity(address) });
    },
  });
}
