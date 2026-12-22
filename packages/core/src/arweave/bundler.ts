import { userErrorMessage } from "../models/user-errors";
import { trimTrailingSlashes } from "../models/network";
import { isSuccessStatus } from "../models/http";

/**
 * Posts an already-signed data item's raw bytes to the bundler's `/tx`
 * path, appended to whatever URL was given. This lets a bundler served
 * under its own path work as entered.
 */
export async function postDataItemToBundler(bundlerUrl: string, rawBytes: Uint8Array<ArrayBuffer>): Promise<void> {
  const endpoint = `${trimTrailingSlashes(bundlerUrl)}/tx`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: rawBytes,
  });

  if (!isSuccessStatus(response.status)) {
    throw new Error(
      userErrorMessage("bundlerSubmitFailed", { bundler: bundlerUrl, status: response.status, statusText: response.statusText }),
    );
  }
}
