import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { bytesToBase64, type FileDownloadResult } from "@gleam/core";
import { serveOnce } from "./comlink-guard";
import { SAVER_REQUEST, type FileSaver } from "./download-channel";

export interface SaverPlugins {
  writeFile(options: { path: string; data: string; directory: Directory; recursive: boolean }): Promise<{ uri: string }>;
  rmdir(options: { path: string; directory: Directory; recursive: boolean }): Promise<void>;
  readdir(options: { path: string; directory: Directory }): Promise<{ files: { name: string }[] }>;
  share(options: { files: string[] }): Promise<unknown>;
}

/** On Android, `FileProvider` shares only this cache folder (`res/xml/file_paths.xml`). */
export const EXPORTS_DIR = "gleam-exports";
const FOLDER_PREFIX = "gleam-export-";

// A sweep never deletes a folder that a save in this session is using.
const live = new Set<string>();

// Both platforms reject with this message when the share sheet closes without an answer.
const SHARE_CANCELLED = "Share canceled";

/**
 * Shares the file from the app's cache. The cache is never backed up. The file
 * is deleted when the sheet closes. Each save gets its own folder. The share
 * sheet then shows the chosen name.
 */
export function createFileSaver(plugins: SaverPlugins): FileSaver {
  return {
    async save({ filename, bytes }): Promise<FileDownloadResult> {
      const name = `${FOLDER_PREFIX}${crypto.randomUUID()}`;
      const folder = `${EXPORTS_DIR}/${name}`;
      live.add(name);
      const directory = Directory.Cache;
      try {
        const { uri } = await plugins.writeFile({
          path: `${folder}/${filename.replace(/[\\/]/g, "_")}`,
          data: bytesToBase64(bytes),
          directory,
          recursive: true,
        });
        await plugins.share({ files: [uri] });
        return { ok: true, filename };
      } catch (error) {
        const cancelled = error instanceof Error && error.message === SHARE_CANCELLED;
        return { ok: false, reason: cancelled ? "cancelled" : "failed" };
      } finally {
        bytes.fill(0);
        await plugins.rmdir({ path: folder, directory, recursive: true }).catch(() => {});
        live.delete(name);
      }
    },
  };
}

export async function sweepExports(plugins: SaverPlugins): Promise<void> {
  try {
    const { files } = await plugins.readdir({ path: EXPORTS_DIR, directory: Directory.Cache });
    await Promise.all(
      files
        .filter(({ name }) => name.startsWith(FOLDER_PREFIX) && !live.has(name))
        .map(({ name }) =>
          plugins.rmdir({ path: `${EXPORTS_DIR}/${name}`, directory: Directory.Cache, recursive: true }).catch(() => {}),
        ),
    );
  } catch {
    // Nothing to sweep, or the cache can't be read.
  }
}

const capacitorPlugins: SaverPlugins = {
  writeFile: (options) => Filesystem.writeFile(options),
  rmdir: (options) => Filesystem.rmdir(options),
  readdir: (options) => Filesystem.readdir(options),
  share: (options) => Share.share(options),
};

export function sweepCapacitorExports(): Promise<void> {
  return sweepExports(capacitorPlugins);
}

export function createCapacitorFileSaver(): FileSaver {
  return createFileSaver(capacitorPlugins);
}

export function serveFileSaver(worker: Worker, saver: FileSaver): void {
  serveOnce(worker, SAVER_REQUEST, saver, ["save"]);
}
