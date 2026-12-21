import { useQuery, type QueryClient } from "@tanstack/react-query";
import type { CollectibleRef, CollectibleSendDraft, RecipientAssessment, RuntimePort, TransferFeeQuote } from "@gleam/core";

const FEE_QUOTE_STALE_MS = 30_000;

function feeQuoteOptions(runtime: RuntimePort, walletId: string, recipient: string, token: string | null) {
  return {
    queryKey: ["sendFeeQuote", walletId, recipient, token] as const,
    queryFn: () =>
      runtime.send<{ walletId: string; recipient: string; token: string | null; amount: string; fee: null }, TransferFeeQuote>({
        type: "estimateTransfer",
        payload: { walletId, recipient, token, amount: "0", fee: null },
      }),
    staleTime: FEE_QUOTE_STALE_MS,
    retry: false,
  };
}

export function useSendFeeQuote(runtime: RuntimePort, walletId: string, recipient: string | undefined, token: string | null) {
  return useQuery({
    ...feeQuoteOptions(runtime, walletId, recipient ?? "", token),
    enabled: recipient !== undefined,
  });
}

export function fetchSendFeeQuote(
  queryClient: QueryClient,
  runtime: RuntimePort,
  walletId: string,
  recipient: string,
  token: string | null,
): Promise<TransferFeeQuote> {
  return queryClient.fetchQuery(feeQuoteOptions(runtime, walletId, recipient, token));
}

function collectibleFeeQuoteOptions(runtime: RuntimePort, walletId: string, recipient: string, collectible: CollectibleRef) {
  return {
    queryKey: ["collectibleFeeQuote", walletId, recipient, collectible.id] as const,
    queryFn: () =>
      runtime.send<CollectibleSendDraft, TransferFeeQuote>({
        type: "estimateCollectibleSend",
        payload: { walletId, recipient, collectible },
      }),
    staleTime: FEE_QUOTE_STALE_MS,
    retry: false,
  };
}

export function useCollectibleFeeQuote(runtime: RuntimePort, walletId: string, recipient: string | undefined, collectible: CollectibleRef) {
  return useQuery({
    ...collectibleFeeQuoteOptions(runtime, walletId, recipient ?? "", collectible),
    enabled: recipient !== undefined,
  });
}

export function fetchCollectibleFeeQuote(
  queryClient: QueryClient,
  runtime: RuntimePort,
  walletId: string,
  recipient: string,
  collectible: CollectibleRef,
): Promise<TransferFeeQuote> {
  return queryClient.fetchQuery(collectibleFeeQuoteOptions(runtime, walletId, recipient, collectible));
}

// Starts as soon as a full address is entered, since it reads gateway
// GraphQL and can take far longer than the fee.
export function useRecipientAssessment(runtime: RuntimePort, walletId: string, recipient: string | undefined) {
  return useQuery({
    queryKey: ["recipientAssessment", walletId, recipient ?? ""] as const,
    queryFn: () =>
      runtime.send<{ walletId: string; recipient: string }, RecipientAssessment>({
        type: "assessRecipient",
        payload: { walletId, recipient: recipient ?? "" },
      }),
    enabled: recipient !== undefined,
    staleTime: 60_000,
    retry: false,
  });
}
