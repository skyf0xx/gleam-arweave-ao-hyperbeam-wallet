/** Imports no plugin. The worker bundle stays free of Capacitor, whose bridge exists only on the page. */
import type { CloudFilePort } from "@gleam/core/src/ports/cloud-file.ts";
import { serveOnce } from "./comlink-guard";

/** Google and CloudKit are Capacitor plugins. They are reached from the UI thread. The Drive access token never leaves the page. */
export type CloudFileHost = Omit<CloudFilePort, "provider">;

export const CLOUD_FILE_REQUEST = "gleam:cloud-file";

const METHODS = ["signIn", "read", "write", "remove", "revoke"] as const satisfies ReadonlyArray<keyof CloudFileHost>;

export function serveCloudFile(worker: Worker, file: CloudFileHost): void {
  serveOnce(worker, CLOUD_FILE_REQUEST, file, METHODS);
}
