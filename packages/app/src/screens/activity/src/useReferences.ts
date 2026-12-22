import { useQuery } from "@tanstack/react-query";
import type { Reference, RuntimePort } from "@gleam/core";
import { walletQueryKeys } from "./queryKeys";

export function useReferences(runtime: RuntimePort, address: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: walletQueryKeys.references(address),
    queryFn: () => runtime.send<{ address: string }, Reference[]>({ type: "getReferences", payload: { address } }),
    staleTime: 60_000,
    enabled: options.enabled ?? true,
  });
}
