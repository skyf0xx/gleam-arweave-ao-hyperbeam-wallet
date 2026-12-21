import { z } from "zod";
import { userErrorMessage } from "../models/user-errors";
import type { CloudFilePort } from "../ports/cloud-file";
import { MAX_BACKUP_FILE_BYTES } from "./file";
import { concatBytes } from "../models/bytes";

type Bytes = Uint8Array<ArrayBuffer>;

const FILES_URL = "https://www.googleapis.com/drive/v3/files";
const UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files";
/**
 * Drive's per-app folder. It's hidden from the user's own Drive view,
 * readable only by this app, and it's all the `drive.appdata` scope can reach.
 */
const APP_FOLDER = "appDataFolder";
const FILE_NAME = "vault.bin";

export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";

export interface GoogleAuth {
  /**
   * An access token, or null if there isn't one. With `interactive`
   * false, this never shows UI. With it true, null means the person
   * closed the sign-in window.
   */
  token(interactive: boolean): Promise<string | null>;
  /** Drops a token Google refused. The next `token` call fetches a new one. */
  forget(token: string): Promise<void>;
  revoke(): Promise<void>;
}

const driveFileSchema = z.object({ id: z.string().min(1), modifiedTime: z.string(), size: z.string().optional() });

type DriveFile = z.output<typeof driveFileSchema>;

const driveListSchema = z.object({ files: z.array(z.unknown()).optional().catch(undefined) });

function unreachable(): Error {
  return new Error(userErrorMessage("backupUnreachable"));
}

/**
 * `CloudFilePort` over one file in the Google Drive app folder, through
 * Drive's REST API. Google only ever sees the file's raw bytes. No
 * request carries anything else about the vault.
 */
export function createGoogleDriveFile(auth: GoogleAuth, fetchImpl: typeof fetch = fetch): CloudFilePort {
  async function send(url: string, init: RequestInit, token: string): Promise<Response> {
    try {
      return await fetchImpl(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } });
    } catch {
      throw unreachable();
    }
  }

  /** One Drive call. A refused token is replaced once, silently, before giving up. */
  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await auth.token(false);
    if (token === null) throw new Error(userErrorMessage("backupSignInNeeded"));
    let response = await send(url, init, token);
    if (response.status === 401) {
      await auth.forget(token);
      const fresh = await auth.token(false);
      if (fresh === null) throw new Error(userErrorMessage("backupSignInNeeded"));
      response = await send(url, init, fresh);
    }
    if (response.status === 401) throw new Error(userErrorMessage("backupSignInNeeded"));
    return response;
  }

  /** Every backup file in the app folder, newest first. Two can exist if two devices set up at the same time. */
  async function list(): Promise<DriveFile[]> {
    const query = new URLSearchParams({
      spaces: APP_FOLDER,
      q: `name = '${FILE_NAME}' and trashed = false`,
      fields: "files(id,modifiedTime,size)",
      orderBy: "modifiedTime desc",
      pageSize: "10",
    });
    const response = await call(`${FILES_URL}?${query}`);
    if (!response.ok) throw unreachable();
    const body: unknown = await response.json().catch(() => ({}));
    const list = driveListSchema.safeParse(body);
    // A null body means the response failed to parse. It's not an empty folder.
    if (!list.success && body === null) throw unreachable();
    return (list.data?.files ?? []).flatMap((file) => {
      const parsed = driveFileSchema.safeParse(file);
      return parsed.success ? [parsed.data] : [];
    });
  }

  function fileUrl(id: string, query = ""): string {
    return `${FILES_URL}/${encodeURIComponent(id)}${query}`;
  }

  return {
    provider: "google",

    async signIn(interactive) {
      return (await auth.token(interactive)) !== null;
    },

    async read() {
      const [file] = await list();
      if (!file) return null;
      const updatedAt = Date.parse(file.modifiedTime);
      // Too large to be a backup. Return empty bytes without downloading; the caller treats that as unreadable.
      if (Number(file.size ?? 0) > MAX_BACKUP_FILE_BYTES) return { bytes: new Uint8Array(), updatedAt };
      const response = await call(fileUrl(file.id, "?alt=media"));
      if (response.status === 404) return null;
      if (!response.ok) throw unreachable();
      return { bytes: new Uint8Array(await response.arrayBuffer()), updatedAt };
    },

    async write(bytes) {
      const [file] = await list();
      const response = file
        ? await call(`${UPLOAD_URL}/${encodeURIComponent(file.id)}?uploadType=media`, {
            method: "PATCH",
            headers: { "content-type": "application/octet-stream" },
            body: bytes,
          })
        : await call(`${UPLOAD_URL}?uploadType=multipart`, { method: "POST", ...multipart(bytes) });
      if (!response.ok) throw unreachable();
    },

    async remove() {
      for (const file of await list()) {
        const response = await call(fileUrl(file.id), { method: "DELETE" });
        if (!response.ok && response.status !== 404) throw unreachable();
      }
    },

    revoke: () => auth.revoke(),
  };
}

/** A multipart upload: the file's name and folder, then its bytes. */
function multipart(bytes: Bytes): { headers: Record<string, string>; body: Bytes } {
  const boundary = `gleam-${crypto.randomUUID()}`;
  const encoder = new TextEncoder();
  const head = encoder.encode(
    `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify({ name: FILE_NAME, parents: [APP_FOLDER] })}\r\n` +
      `--${boundary}\r\ncontent-type: application/octet-stream\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${boundary}--`);
  const body = concatBytes(head, bytes, tail);
  return { headers: { "content-type": `multipart/related; boundary=${boundary}` }, body };
}
