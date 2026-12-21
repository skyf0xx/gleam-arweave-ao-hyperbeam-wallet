import { GoogleDriveAuth, type GoogleDriveAuthPlugin } from "@gleam/cloud-backup";
import { createGoogleDriveFile, type GoogleAuth } from "@gleam/core/src/backup/google-drive.ts";
import { singleFlight } from "@gleam/core/src/models/async.ts";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import type { CloudFilePort } from "@gleam/core/src/ports/cloud-file.ts";

const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export function createAndroidGoogleAuth(plugin: GoogleDriveAuthPlugin = GoogleDriveAuth, fetchImpl: typeof fetch = fetch): GoogleAuth {
  async function authorize(interactive: boolean): Promise<string | null> {
    let answer: { accessToken?: unknown };
    try {
      answer = await plugin.authorize({ interactive });
    } catch {
      throw new Error(userErrorMessage("backupUnreachable"));
    }
    const { accessToken } = answer;
    return typeof accessToken === "string" && accessToken.length > 0 ? accessToken : null;
  }

  const consent = singleFlight(() => authorize(true));

  return {
    token(interactive) {
      return interactive ? consent() : authorize(false);
    },

    async forget(token) {
      await plugin.clearToken({ token }).catch(() => {});
    },

    async revoke() {
      const token = await authorize(false).catch(() => null);
      if (!token) return;
      // Revoking the token ends the grant on Google's side. The endpoint
      // sends no CORS headers. Its response can't be read. Only the request itself counts.
      await fetchImpl(REVOKE_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
      }).catch(() => {});
      await plugin.clearToken({ token }).catch(() => {});
    },
  };
}

export function createAndroidGoogleDriveFile(): CloudFilePort {
  return createGoogleDriveFile(createAndroidGoogleAuth());
}
