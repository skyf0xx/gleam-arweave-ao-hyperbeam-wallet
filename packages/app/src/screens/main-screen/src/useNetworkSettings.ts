import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NetworkSettings, RuntimePort } from "@gleam/core";

// Not address-scoped, matching `useTokenPrices`.
const NETWORK_SETTINGS_QUERY_KEY = ["networkSettings"] as const;

export function useNetworkSettings(runtime: RuntimePort, enabled = true) {
  return useQuery({
    queryKey: NETWORK_SETTINGS_QUERY_KEY,
    queryFn: () => runtime.send<void, NetworkSettings>({ type: "getNetworkSettings", payload: undefined }),
    enabled,
  });
}

export function useSaveNetworkSettings(runtime: RuntimePort) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (next: NetworkSettings) => runtime.send<NetworkSettings, void>({ type: "setNetworkSettings", payload: next }),
    onSuccess: (_result, next) => {
      queryClient.setQueryData(NETWORK_SETTINGS_QUERY_KEY, next);
    },
  });
}
