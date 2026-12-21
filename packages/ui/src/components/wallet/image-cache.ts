import { useEffect, useState } from "react";

/**
 * Keeps Arweave images on the device.
 * Entries are keyed by tx id. A tx id's bytes never change, so entries never expire.
 * Gateways send no caching headers. Without this cache, every popup open refetches each image through the gateway's sandbox redirect.
 * Keying by tx id, not URL, means the cache survives a gateway switch.
 */
export interface ImageCacheOptions {
  name: string;
  /** Host for the cache keys, which are never fetched. The Cache API needs http(s) keys. */
  keyHost: string;
  maxEntries: number;
  accepts: (contentType: string) => boolean;
  /** Larger bodies are drawn from the plain URL instead. */
  maxBytes?: number;
}

/** Only a body worth keeping. Some gateways answer 200 with an empty body. A flaky link can cut a body short. */
function complete(bytes: ArrayBuffer, contentLength: string | null): boolean {
  if (bytes.byteLength === 0) return false;
  const declared = contentLength === null ? NaN : Number(contentLength);
  return Number.isNaN(declared) || declared === bytes.byteLength;
}

/** Collectible media loads from `/raw/<id>` (`core/ao/collectibles.ts`). */
const TX_ID_PATH = /^\/(?:raw\/)?([A-Za-z0-9_-]{43})$/;

function txIdOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    return TX_ID_PATH.exec(parsed.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

function cacheAvailable(): boolean {
  return typeof caches !== "undefined" && typeof URL.createObjectURL === "function";
}

function mediaType(contentType: string): string {
  return contentType.split(";")[0]!.trim().toLowerCase();
}

export interface ImageCache {
  /** Returns `undefined` while the cache is read. Returns the URL itself when the cache can't serve it. */
  useCachedImage: (url: string | null | undefined, attempt?: number) => string | null | undefined;
  forget: (url: string) => void;
  resetForTests: () => void;
}

export function createImageCache(options: ImageCacheOptions): ImageCache {
  const { name, keyHost, maxEntries, accepts, maxBytes = Infinity } = options;
  /** Object URLs last as long as the page. Every element that shows the image shares one. */
  const resolved = new Map<string, string>();
  const pending = new Map<string, Promise<string | null>>();

  const cacheKey = (txId: string) => `https://${keyHost}/${txId}`;

  async function trim(cache: Cache): Promise<void> {
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - maxEntries)).map((key) => cache.delete(key)));
  }

  /** An object URL for the image, or null if it can't be fetched. The caller then uses the plain URL. */
  async function load(txId: string, url: string): Promise<string | null> {
    const cache = await caches.open(name);
    const hit = await cache.match(cacheKey(txId));
    if (hit) {
      const type = mediaType(hit.headers.get("content-type") ?? "");
      const bytes = await hit.arrayBuffer();
      if (accepts(type) && bytes.byteLength > 0) return URL.createObjectURL(new Blob([bytes], { type }));
      await cache.delete(cacheKey(txId));
    }

    const response = await fetch(url, { referrerPolicy: "no-referrer", credentials: "omit" });
    const type = mediaType(response.headers.get("content-type") ?? "");
    if (!response.ok || !accepts(type)) return null;
    const bytes = await response.arrayBuffer();
    if (!complete(bytes, response.headers.get("content-length")) || bytes.byteLength > maxBytes) return null;
    await cache.put(cacheKey(txId), new Response(bytes, { headers: { "content-type": type } }));
    void trim(cache).catch(() => undefined);
    return URL.createObjectURL(new Blob([bytes], { type }));
  }

  function cached(txId: string, url: string): Promise<string | null> {
    let promise = pending.get(txId);
    if (!promise) {
      promise = load(txId, url)
        .catch(() => null)
        .then((objectUrl) => {
          if (objectUrl) resolved.set(txId, objectUrl);
          else pending.delete(txId);
          return objectUrl;
        });
      pending.set(txId, promise);
    }
    return promise;
  }

  function forget(url: string): void {
    const txId = txIdOf(url);
    if (!txId) return;
    const objectUrl = resolved.get(txId);
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    resolved.delete(txId);
    pending.delete(txId);
    if (cacheAvailable()) void caches.open(name).then((cache) => cache.delete(cacheKey(txId))).catch(() => undefined);
  }

  /** Changing `attempt` reads the image again, after a failed draw. */
  function useCachedImage(url: string | null | undefined, attempt = 0): string | null | undefined {
    const txId = url && cacheAvailable() ? txIdOf(url) : null;
    const [loaded, setLoaded] = useState<{ txId: string; attempt: number; src: string } | null>(null);

    useEffect(() => {
      if (!txId || !url || resolved.has(txId)) return;
      let live = true;
      void cached(txId, url).then((objectUrl) => {
        if (live) setLoaded({ txId, attempt, src: objectUrl ?? url });
      });
      return () => {
        live = false;
      };
    }, [txId, url, attempt]);

    if (!url) return null;
    if (!txId) return url;
    return resolved.get(txId) ?? (loaded?.txId === txId && loaded.attempt === attempt ? loaded.src : undefined);
  }

  return {
    useCachedImage,
    forget,
    resetForTests: () => {
      resolved.clear();
      pending.clear();
    },
  };
}
