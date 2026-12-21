import { useQuery } from "@tanstack/react-query";
import type { RuntimePort, ScanStats } from "@gleam/core";

const SCAN_STATS_STALE_MS = 10 * 60_000;

export function useScanStats(runtime: RuntimePort) {
  return useQuery({
    queryKey: ["scans", "stats"],
    queryFn: () => runtime.send<undefined, ScanStats | null>({ type: "getScanStats", payload: undefined }),
    staleTime: SCAN_STATS_STALE_MS,
    retry: false,
  });
}
