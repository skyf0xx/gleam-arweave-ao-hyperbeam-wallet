/**
 * Saves a file to the user's downloads. Implemented by
 * `apps/extension/src/adapters/downloads.ts` over `browser.downloads`;
 * `core` and the handlers only see this interface.
 */
export type FileDownloadResult =
  | { ok: true; filename: string }
  | { ok: false; reason: "cancelled" | "failed" | "permission" };

export interface DownloadPort {
  isAllowed(): Promise<boolean>;
  /**
   * The permission grant needs a user gesture in an extension page.
   * This waits a while for it. It resolves false if the grant never
   * arrives, or if the signal aborts first.
   */
  ensureAllowed(signal?: AbortSignal): Promise<boolean>;
  saveFile(file: { filename: string; mimeType: string; bytes: Uint8Array }): Promise<FileDownloadResult>;
}
