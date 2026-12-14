/**
 * `blob:` URLs for files the background saves with `downloads.download`.
 *
 * Chrome reports every download's URL to each extension holding the
 * `downloads` permission, so a keyfile saved from a `data:` URL hands the
 * key to all of them. A `blob:` URL carries no bytes, and only this
 * extension's origin can fetch it. A service worker can't create one, so
 * the keyring document, the extension's one offscreen document, does.
 */
export interface FileUrls {
  create(bytes: Uint8Array<ArrayBuffer>, mimeType: string): string;
  /** Revokes a URL `create` returned; ignores any other. */
  revoke(url: string): void;
}

type UrlApi = Pick<typeof URL, "createObjectURL" | "revokeObjectURL">;

export function createFileUrls(urlApi: UrlApi = URL): FileUrls {
  const live = new Set<string>();
  return {
    create(bytes, mimeType) {
      const url = urlApi.createObjectURL(new Blob([bytes], { type: mimeType }));
      live.add(url);
      return url;
    },
    revoke(url) {
      if (!live.delete(url)) return;
      urlApi.revokeObjectURL(url);
    },
  };
}
