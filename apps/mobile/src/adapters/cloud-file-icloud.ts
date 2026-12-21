import { CLOUD_ERROR, ICloudFile, type ICloudFilePlugin } from "@gleam/cloud-backup";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import type { CloudFilePort } from "@gleam/core/src/ports/cloud-file.ts";
import { base64ToBytes, bytesToBase64 } from "@gleam/core/src/vault/base64.ts";
import { pluginErrorCode } from "./plugin-error";

type Bytes = Uint8Array<ArrayBuffer>;

/** Returns empty bytes when `text` isn't base64. The runtime reads that as an unreadable backup. */
function fromBase64(text: string): Bytes {
  try {
    return base64ToBytes(text);
  } catch {
    return new Uint8Array();
  }
}

function failure(error: unknown): Error {
  const code = pluginErrorCode(error);
  return new Error(userErrorMessage(code === CLOUD_ERROR.notSignedIn ? "backupSignInNeeded" : "backupUnreachable"));
}

/** No sign-in screen. The iCloud account is the account. Apple holds the grant. `revoke` does nothing. */
export function createICloudFile(plugin: ICloudFilePlugin = ICloudFile): CloudFilePort {
  async function call<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      throw failure(error);
    }
  }

  return {
    provider: "icloud",

    async signIn() {
      try {
        return (await plugin.available()).available === true;
      } catch {
        return false;
      }
    },

    async read() {
      const { data, modifiedAt } = await call(() => plugin.read());
      if (typeof data !== "string") return null;
      return { bytes: fromBase64(data), updatedAt: typeof modifiedAt === "number" && Number.isFinite(modifiedAt) ? modifiedAt : 0 };
    },

    async write(bytes) {
      await call(() => plugin.write({ data: bytesToBase64(bytes) }));
    },

    async remove() {
      await call(() => plugin.remove());
    },

    revoke: async () => {},
  };
}
