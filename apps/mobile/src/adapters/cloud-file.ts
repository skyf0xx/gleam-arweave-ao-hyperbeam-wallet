import * as Comlink from "comlink";
import type { BackupProvider } from "@gleam/core/src/models/backup.ts";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import type { CloudFilePort } from "@gleam/core/src/ports/cloud-file.ts";
import { requestChannel, type WorkerScope } from "./comlink-guard";
import { CLOUD_FILE_REQUEST, type CloudFileHost } from "./cloud-file-channel";

/** Every call goes to the UI thread, which holds the plugin. This checks the returned shape. The bytes stay untrusted until decrypted. */
export function createWorkerCloudFile(scope: WorkerScope, provider: BackupProvider): CloudFilePort {
  const host = requestChannel<CloudFileHost>(scope, CLOUD_FILE_REQUEST);
  return {
    provider,
    signIn: async (interactive) => (await host.signIn(interactive)) === true,
    async read() {
      const file: unknown = await host.read();
      if (file === null) return null;
      const { bytes, updatedAt } = (file ?? {}) as Record<string, unknown>;
      if (!ArrayBuffer.isView(bytes) || typeof updatedAt !== "number" || !Number.isFinite(updatedAt)) {
        throw new Error(userErrorMessage("backupUnreachable"));
      }
      return { bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice(), updatedAt };
    },
    async write(bytes) {
      const copy = bytes.slice();
      await host.write(Comlink.transfer(copy, [copy.buffer]));
    },
    remove: () => host.remove(),
    revoke: () => host.revoke(),
  };
}
