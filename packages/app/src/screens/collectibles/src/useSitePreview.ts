import { useQuery, type QueryClient } from "@tanstack/react-query";
import { nameSiteUrl, type Collectible } from "@gleam/core";
import { walletQueryKeys } from "../../activity";
import { fetchSitePreview, type SitePreview } from "./site-preview";

const PREVIEW_STALE_MS = 24 * 60 * 60 * 1000;
/** Long enough for a new target to be mined and served. */
const NEW_TARGET_WAIT_MS = 30 * 60 * 1000;

/** The page a name or reference opens. Its host comes from the name's label or the reference's byte offset, never from a tag. */
export function siteUrlFor(collectible: Collectible, gatewayUrl: string | undefined): string | undefined {
  if (collectible.reference) return collectible.reference.host ? `https://${collectible.reference.host}/` : undefined;
  const name = collectible.permawebName;
  return name && gatewayUrl ? nameSiteUrl(name.label, gatewayUrl) : undefined;
}

export interface SitePreviewSource {
  address: string;
  /** Missing until the network settings load. */
  gatewayUrl: string | undefined;
}

/** With `load` false it returns only what is already cached. */
export function useSitePreview(item: Collectible, { address, gatewayUrl }: SitePreviewSource, load: boolean): SitePreview | undefined {
  const siteUrl = siteUrlFor(item, gatewayUrl);
  const query = useQuery({
    queryKey: [...walletQueryKeys.sitePreviews(address), item.id, siteUrl ?? null] as const,
    queryFn: () => (siteUrl && gatewayUrl ? fetchSitePreview(siteUrl, gatewayUrl) : null),
    enabled: load && siteUrl !== undefined && gatewayUrl !== undefined,
    staleTime: PREVIEW_STALE_MS,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  return query.data ?? undefined;
}

/** The name keeps serving its old page until the change is mined, so its preview is dropped and read again later. */
export function clearSitePreview(queryClient: QueryClient, address: string, id: string): void {
  queryClient.setQueriesData<SitePreview | null>({ queryKey: [...walletQueryKeys.sitePreviews(address), id] }, null, {
    updatedAt: Date.now() - PREVIEW_STALE_MS + NEW_TARGET_WAIT_MS,
  });
}
