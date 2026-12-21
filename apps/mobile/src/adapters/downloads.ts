import * as Comlink from "comlink";
import type { DownloadPort } from "@gleam/core";
import { requestChannel, type WorkerScope } from "./comlink-guard";
import { SAVER_REQUEST, type FileSaver } from "./download-channel";

/** The UI thread opens the share sheet. No OS permission is needed. */
export function createWorkerDownloads(scope: WorkerScope): DownloadPort {
  const saver = requestChannel<FileSaver>(scope, SAVER_REQUEST);
  return {
    isAllowed: async () => true,
    ensureAllowed: async () => true,
    async saveFile({ filename, mimeType, bytes }) {
      // The UI side zeroes the copy when the save ends.
      const copy = bytes.slice();
      try {
        return await saver.save(Comlink.transfer({ filename, mimeType, bytes: copy }, [copy.buffer]));
      } catch {
        return { ok: false, reason: "failed" };
      }
    },
  };
}
