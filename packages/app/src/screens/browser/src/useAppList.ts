import { useQuery } from "@tanstack/react-query";
import type { ListedApp } from "@gleam/core";
import { usePlatform } from "../../../app-platform/context";

/** Shown until a list has been read. */
export const FALLBACK_APPS: readonly ListedApp[] = [{ url: "https://arweave.net/", name: "arweave.net" }];

/** The dApps to list, alphabetically. */
export function useAppList(): readonly ListedApp[] {
  const { runtime } = usePlatform();
  const { data } = useQuery({
    queryKey: ["appList"],
    queryFn: () => runtime.send<undefined, ListedApp[]>({ type: "getAppList", payload: undefined }),
    staleTime: 60 * 60_000,
  });
  return data?.length ? [...data].sort((a, b) => a.name.localeCompare(b.name)) : FALLBACK_APPS;
}
