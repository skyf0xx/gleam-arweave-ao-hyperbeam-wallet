import { useEffect, useRef, useState } from "react";
import { AtSign, AudioLines, File, FileText, Film, Globe, Image as ImageIcon, Link, type LucideIcon } from "lucide-react";
import type { CollectibleKind } from "@gleam/core";
import { cn } from "../../primitives/cn";
import { createImageCache } from "./image-cache";

/**
 * Raster images only. NFT media is untrusted.
 * An SVG blob would run on the wallet's origin, not the gateway's sandbox.
 */
const CACHED_TYPES: ReadonlySet<string> = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]);

const collectibleImages = createImageCache({
  name: "collectible-images",
  keyHost: "collectible-image.invalid",
  maxEntries: 300,
  accepts: (type) => CACHED_TYPES.has(type),
  maxBytes: 5 * 1024 * 1024,
});

export const resetCollectibleImageCacheForTests = collectibleImages.resetForTests;

/** A failed load is retried before the file icon shows. */
const RETRY_DELAYS_MS = [1500, 4000, 10_000];

interface LoadState {
  url: string | undefined;
  tries: number;
  loaded: boolean;
  errored: boolean;
}

const fresh = (url: string | undefined): LoadState => ({ url, tries: 0, loaded: false, errored: false });

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** Media loads only through `<img>` or a muted `<video>`. NFT media is untrusted. No element that can run script or navigate is used. */
export interface CollectibleThumbnailProps {
  name: string;
  imageUrl?: string;
  /** Used only when there is no `imageUrl`. */
  videoUrl?: string;
  play?: boolean;
  /** A name or reference never loads media and always shows its icon. */
  kind?: CollectibleTileKind;
  /** Shown under the icon on a tile large enough to read it. */
  kindLabel?: string;
  className?: string;
  decorative?: boolean;
}

export type CollectibleTileKind = CollectibleKind | "name" | "reference";

export function CollectibleThumbnail({
  name,
  imageUrl: givenImageUrl,
  videoUrl: givenVideoUrl,
  play = false,
  kind,
  kindLabel,
  className,
  decorative = false,
}: CollectibleThumbnailProps) {
  const iconOnly = kind === "name" || kind === "reference";
  const imageUrl = iconOnly ? undefined : givenImageUrl;
  const videoUrl = iconOnly ? undefined : givenVideoUrl;
  const mediaUrl = imageUrl ?? videoUrl;
  const [stored, setStored] = useState<LoadState>(() => fresh(mediaUrl));
  const load = stored.url === mediaUrl ? stored : fresh(mediaUrl);
  const cachedImage = collectibleImages.useCachedImage(imageUrl, load.tries);
  const src = imageUrl !== undefined ? cachedImage : videoUrl;
  const update = (change: (current: LoadState) => LoadState) =>
    setStored((previous) => change(previous.url === mediaUrl ? previous : fresh(mediaUrl)));

  const failed = load.errored && load.tries >= RETRY_DELAYS_MS.length;
  const waitingToRetry = load.errored && !failed;

  useEffect(() => {
    if (!waitingToRetry) return;
    const retry = () =>
      setStored((previous) =>
        previous.url === mediaUrl && previous.errored ? { ...previous, tries: previous.tries + 1, errored: false } : previous,
      );
    const timer = setTimeout(retry, RETRY_DELAYS_MS[load.tries]);
    window.addEventListener("online", retry);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", retry);
    };
  }, [waitingToRetry, load.tries, mediaUrl]);

  const showMedia = typeof src === "string" && !load.errored;
  const pending = mediaUrl !== undefined && !load.loaded && !failed;
  const fade = typeof src === "string" && !src.startsWith("blob:");
  const mediaClass = cn(
    "h-full w-full object-cover",
    fade && "transition-opacity duration-300 ease-out",
    fade && !load.loaded && "opacity-0",
  );
  const loop = play && !prefersReducedMotion();
  const video = useRef<HTMLVideoElement>(null);

  // `autoPlay` only applies at load. A gallery item that comes into view loads fresh and plays.
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (loop) void element.play?.()?.catch?.(() => {});
    else element.pause?.();
  }, [loop]);

  if (mediaUrl === undefined || failed) {
    return <IconTile name={name} kind={kind} kindLabel={kindLabel} decorative={decorative} className={className} />;
  }

  return (
    <div
      data-testid="collectible-tile"
      data-loading={pending || undefined}
      className={cn("relative aspect-square w-full overflow-hidden rounded-lg bg-mist", pending && "gleam-shimmer", className)}
    >
      {showMedia && imageUrl === undefined ? (
        <video
          ref={video}
          key={load.tries}
          src={src}
          aria-label={decorative ? undefined : name}
          aria-hidden={decorative || undefined}
          muted
          playsInline
          loop={loop}
          autoPlay={loop}
          preload="metadata"
          disablePictureInPicture
          disableRemotePlayback
          onLoadedData={() => update((current) => ({ ...current, loaded: true }))}
          onError={() => update((current) => ({ ...current, errored: true }))}
          className={mediaClass}
        />
      ) : showMedia ? (
        <img
          key={load.tries}
          src={src}
          alt={decorative ? "" : name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => update((current) => ({ ...current, loaded: true }))}
          onError={() => {
            if (imageUrl !== undefined && src?.startsWith("blob:")) collectibleImages.forget(imageUrl);
            update((current) => ({ ...current, errored: true }));
          }}
          className={mediaClass}
          style={{ objectFit: "cover" }}
        />
      ) : null}
    </div>
  );
}

const KIND_ICONS: Record<CollectibleTileKind, LucideIcon> = {
  image: ImageIcon,
  video: Film,
  audio: AudioLines,
  web: Globe,
  document: FileText,
  file: File,
  name: AtSign,
  reference: Link,
};

interface IconTileProps {
  name: string;
  kind: CollectibleTileKind | undefined;
  kindLabel: string | undefined;
  decorative: boolean;
  className: string | undefined;
}

/** Stands in for media: the kind's icon on a plate, with its label under it once the tile is large enough to read it. */
function IconTile({ name, kind = "file", kindLabel, decorative, className }: IconTileProps) {
  const Icon = KIND_ICONS[kind];
  return (
    <div
      data-testid="collectible-tile"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
      className={cn("@container relative aspect-square w-full overflow-hidden rounded-lg bg-mist", className)}
    >
      <div data-testid="collectible-placeholder" className="flex h-full w-full flex-col items-center justify-center gap-[5cqw]">
        <span className="flex items-center justify-center rounded-full text-muted @min-[96px]:size-[26cqw] @min-[96px]:bg-background @min-[96px]:text-foreground">
          <Icon absoluteStrokeWidth strokeWidth={1.5} aria-hidden="true" data-kind={kind} className="size-[44cqw] @min-[96px]:size-[11cqw]" />
        </span>
        {kindLabel ? (
          <span className="hidden font-medium text-muted @min-[96px]:block" style={{ fontSize: "clamp(12px, 3.6cqw, 17px)" }}>
            {kindLabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}
