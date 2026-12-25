import type { Collectible } from "@gleam/core";
import { CollectibleThumbnail } from "@gleam/ui/src/components/wallet/index.ts";
import { useT } from "../../../i18n";
import { UntrustedText } from "../../../approval/UntrustedText";
import type { SitePreview } from "./site-preview";
import { tileKind, tileKindLabel } from "./tile-kind";
import { useSitePreview, type SitePreviewSource } from "./useSitePreview";

export interface CollectibleTileProps {
  item: Collectible;
  source: SitePreviewSource;
  /** Whether to read the page of a name or reference that has no cached preview. */
  loadPreview: boolean;
  play?: boolean;
  decorative?: boolean;
  className?: string;
}

/** A collectible's picture. A name or reference shows what its page offers: media, else its icon and title. */
export function CollectibleTile({ item, source, loadPreview, play, decorative, className }: CollectibleTileProps) {
  const t = useT();
  const preview = useSitePreview(item, source, loadPreview);
  const tileTitle = hasMedia(preview) ? undefined : preview?.title;
  return (
    <CollectibleThumbnail
      name={item.name}
      imageUrl={item.imageUrl}
      videoUrl={item.videoUrl}
      sitePreview={preview}
      play={play}
      kind={tileKind(item)}
      kindLabel={tileTitle ? <UntrustedText text={tileTitle} /> : tileKindLabel(t, item)}
      decorative={decorative}
      className={className}
    />
  );
}

/** The page's title, for under the item's own name. Empty when the tile already shows it. */
export function SiteTitle({ item, source, className }: { item: Collectible; source: SitePreviewSource; className?: string }) {
  const preview = useSitePreview(item, source, false);
  return <p className={className}>{hasMedia(preview) && preview?.title ? <UntrustedText text={preview.title} /> : null}</p>;
}

function hasMedia(preview: SitePreview | undefined): boolean {
  return preview?.imageUrl !== undefined || preview?.videoUrl !== undefined;
}
