import { useEffect, useRef, useState } from "react";
import { File, FileText, Globe, Music, type LucideIcon } from "lucide-react";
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
  kind?: CollectibleKind;
  kindLabel?: string;
  className?: string;
  decorative?: boolean;
  /** A Permaweb Name's label. The tile shows `@label` instead of media. */
  nameLabel?: string;
}

export function CollectibleThumbnail({
  name,
  imageUrl,
  videoUrl,
  play = false,
  kind,
  kindLabel,
  className,
  decorative = false,
  nameLabel,
}: CollectibleThumbnailProps) {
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

  if (nameLabel !== undefined) {
    return (
      <div
        data-testid="collectible-tile"
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : name}
        aria-hidden={decorative || undefined}
        className={cn("@container relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg bg-mist p-[8%] text-foreground", className)}
      >
        {/* Below 72px only the @ fits. Above that the label shrinks as the tile grows. */}
        <span className="text-[45cqw] font-semibold leading-none @min-[72px]:hidden">@</span>
        <span
          className="hidden break-all text-center font-semibold leading-tight @min-[72px]:line-clamp-3"
          style={{ fontSize: `${nameTileFontCqw(nameLabel)}cqw` }}
        >
          @{nameLabel}
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="collectible-tile"
      data-loading={pending || undefined}
      className={cn("relative aspect-square w-full overflow-hidden rounded-lg bg-mist", pending && "gleam-shimmer", className)}
    >
      {mediaUrl !== undefined && !failed ? (
        showMedia && imageUrl === undefined ? (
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
        ) : null
      ) : (
        <div data-testid="collectible-placeholder" className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-faint">
          <KindIcon kind={kind} />
          {kindLabel ? <span className="text-label">{kindLabel}</span> : null}
        </div>
      )}
    </div>
  );
}

function nameTileFontCqw(label: string): number {
  return Math.max(8, Math.min(22, 150 / (label.length + 1)));
}

const KIND_ICONS: Partial<Record<CollectibleKind, LucideIcon>> = { document: FileText, audio: Music, web: Globe };

function KindIcon({ kind }: { kind: CollectibleKind | undefined }) {
  const Icon = (kind && KIND_ICONS[kind]) ?? File;
  return <Icon size={22} strokeWidth={1.5} aria-hidden="true" data-kind={Icon === File ? "file" : kind} />;
}
