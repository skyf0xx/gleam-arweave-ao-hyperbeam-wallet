import type { FileDownloadResult } from "@gleam/core";

/** Filesystem and Share are Capacitor plugins. The share sheet runs on the UI thread. */
export interface FileSaver {
  save(file: { filename: string; mimeType: string; bytes: Uint8Array }): Promise<FileDownloadResult>;
}

export const SAVER_REQUEST = "gleam:file-saver";
