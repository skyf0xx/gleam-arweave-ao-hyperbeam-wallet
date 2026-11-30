import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AirgapMode, AirgapModeChange, RuntimePort } from "@gleam/core";

const AIRGAP_MODE_QUERY_KEY = ["airgapMode"] as const;

/**
 * Whether Airgap mode is on, or `undefined` while it loads. A shell without
 * the mode reads it as off. A failed read counts as on, so the screens that
 * fetch from the network stay closed until the setting is known.
 */
export function useAirgapMode(runtime: RuntimePort, supported: boolean): boolean | undefined {
  const query = useQuery({
    queryKey: AIRGAP_MODE_QUERY_KEY,
    queryFn: () => runtime.send<void, AirgapMode>({ type: "getAirgapMode", payload: undefined }),
    enabled: supported,
  });
  if (!supported) return false;
  if (query.isError) return true;
  return query.data?.enabled;
}

export function useSetAirgapMode(runtime: RuntimePort) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: AirgapModeChange) => runtime.send<AirgapModeChange, void>({ type: "setAirgapMode", payload: change }),
    onSuccess: (_result, change) => {
      queryClient.setQueryData<AirgapMode>(AIRGAP_MODE_QUERY_KEY, { enabled: change.enabled });
    },
  });
}
