import { browser, type Browser } from "wxt/browser";
import { errorMessage, type DownloadPort, type FileDownloadResult } from "@gleam/core";

type DownloadsApi = Pick<typeof Browser.downloads, "download" | "search" | "erase" | "onChanged">;
type PermissionsApi = Pick<typeof Browser.permissions, "contains" | "onAdded">;

export const DOWNLOADS_PERMISSION = "downloads";

// The sweep erases the rows of this adapter's blob: URLs and of the data: URLs older releases saved. A data: row holds the keyfile itself.
const SAVED_URL_PATTERN = "^(blob:chrome-extension://|data:application/json;base64,)";
const SAVED_URL = new RegExp(SAVED_URL_PATTERN);

const PERMISSION_WAIT_MS = 60_000;
const SETTLE_TIMEOUT_MS = 120_000;

/** Where a file's bytes are served from while Chrome downloads them. */
export interface FileUrlSource {
  create(bytes: Uint8Array, mimeType: string): Promise<string>;
  revoke(url: string): Promise<void>;
}

export interface DownloadPortOptions {
  downloads?: DownloadsApi;
  permissions?: PermissionsApi;
  permissionWaitMs?: number;
  settleTimeoutMs?: number;
}

// Waits for the optional `downloads` permission. The popup requests it, and Chrome closes the popup when the prompt opens.
// Chrome shows each download's URL to every extension with `downloads`, so the bytes come from a `blob:` URL only this extension can fetch.
// The URL is revoked and the history row erased once the download settles. `saveAs` is unset. Chrome's own save-dialog setting decides.
export function createDownloadPort(fileUrls: FileUrlSource, options: DownloadPortOptions = {}): DownloadPort {
  const permissionWaitMs = options.permissionWaitMs ?? PERMISSION_WAIT_MS;
  const settleTimeoutMs = options.settleTimeoutMs ?? SETTLE_TIMEOUT_MS;
  return {
    async isAllowed() {
      const permissions = options.permissions ?? browser.permissions;
      return permissions.contains({ permissions: [DOWNLOADS_PERMISSION] }).catch(() => false);
    },

    async ensureAllowed(signal) {
      const permissions = options.permissions ?? browser.permissions;
      if (signal?.aborted) return false;
      return new Promise<boolean>((resolve) => {
        let done = false;
        const finish = (allowed: boolean) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          permissions.onAdded.removeListener(onAdded);
          signal?.removeEventListener("abort", onAbort);
          resolve(allowed);
        };
        const onAbort = () => finish(false);
        signal?.addEventListener("abort", onAbort);
        const onAdded = (added: Browser.permissions.Permissions) => {
          if (added.permissions?.includes(DOWNLOADS_PERMISSION)) finish(true);
        };
        const timer = setTimeout(() => finish(false), permissionWaitMs);
        permissions.onAdded.addListener(onAdded);
        void permissions.contains({ permissions: [DOWNLOADS_PERMISSION] }).then(
          (allowed) => {
            if (allowed) finish(true);
          },
          () => {},
        );
      });
    },

    async saveFile({ filename, mimeType, bytes }) {
      const api = options.downloads ?? browser.downloads;
      let url: string;
      try {
        url = await fileUrls.create(bytes, mimeType);
      } catch {
        return { ok: false, reason: "failed" };
      }
      try {
        let id: number;
        try {
          id = await api.download({ url, filename, conflictAction: "uniquify" });
        } catch (error) {
          // Chrome rejects with "Download canceled" when the user dismisses
          // the save dialog before the download is created.
          const message = errorMessage(error);
          return { ok: false, reason: /cancel/i.test(message) ? "cancelled" : "failed" };
        }
        const result = await settled(api, id, filename, settleTimeoutMs);
        await api.erase({ id }).catch(() => {});
        return result;
      } finally {
        await fileUrls.revoke(url).catch(() => {});
      }
    },
  };
}

function settled(api: DownloadsApi, id: number, filename: string, timeoutMs: number): Promise<FileDownloadResult> {
  return new Promise((resolve) => {
    let done = false;
    const end = (result: FileDownloadResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      api.onChanged.removeListener(listener);
      resolve(result);
    };
    const finish = (state: string | undefined, error: string | undefined, path: string | undefined) => {
      if (state === "complete") end({ ok: true, filename: basename(path) ?? filename });
      else if (state === "interrupted") end({ ok: false, reason: error === "USER_CANCELED" ? "cancelled" : "failed" });
    };
    const listener = (delta: Browser.downloads.DownloadDelta) => {
      if (delta.id !== id || !delta.state) return;
      void api.search({ id }).then(
        ([item]) => finish(delta.state?.current, item?.error ?? delta.error?.current, item?.filename),
        () => finish(delta.state?.current, delta.error?.current, undefined),
      );
    };
    // An open save dialog can keep a download pending indefinitely.
    const timer = setTimeout(() => end({ ok: false, reason: "failed" }), timeoutMs);
    api.onChanged.addListener(listener);
    // A small download can finish before the listener above is attached.
    void api.search({ id }).then(
      ([item]) => finish(item?.state, item?.error, item?.filename),
      () => {},
    );
  });
}

function basename(path: string | undefined): string | undefined {
  if (!path) return undefined;
  return path.split(/[\\/]/).pop() || undefined;
}

function isOwnSettledSave(item: Browser.downloads.DownloadItem, extensionId: string): boolean {
  return (
    item.byExtensionId === extensionId &&
    SAVED_URL.test(item.url) &&
    item.state !== "in_progress"
  );
}

export async function eraseSavedDownloads(api: DownloadsApi, extensionId: string): Promise<void> {
  const items = await api.search({ urlRegex: SAVED_URL_PATTERN }).catch(() => []);
  await Promise.all(
    items
      .filter((item) => isOwnSettledSave(item, extensionId))
      .map((item) => api.erase({ id: item.id }).catch(() => [])),
  );
}

// Run at top level. Chrome wakes a stopped worker for `downloads.onChanged` only for listeners added synchronously at startup.
// `browser.downloads` is undefined until the permission is granted. The watch also starts on `permissions.onAdded`.
export function watchDownloadHistory(
  extensionId: string,
  apis: { downloads?: DownloadsApi; permissions?: PermissionsApi } = {},
): void {
  let watching = false;
  const start = () => {
    const downloads = apis.downloads ?? browser.downloads;
    if (watching || !downloads) return;
    watching = true;
    downloads.onChanged.addListener((delta) => {
      const state = delta.state?.current;
      if (state !== "complete" && state !== "interrupted") return;
      void downloads.search({ id: delta.id }).then(
        (items) =>
          Promise.all(
            items
              .filter((item) => isOwnSettledSave(item, extensionId))
              .map((item) => downloads.erase({ id: item.id }).catch(() => [])),
          ),
        () => {},
      );
    });
    void eraseSavedDownloads(downloads, extensionId);
  };
  start();
  (apis.permissions ?? browser.permissions)?.onAdded.addListener((added) => {
    if (added.permissions?.includes(DOWNLOADS_PERMISSION)) start();
  });
}
