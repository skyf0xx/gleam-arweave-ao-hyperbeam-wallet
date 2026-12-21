import { isArweaveGateway } from "./gateway";

/**
 * Each fallback must expose an `/info` endpoint like arweave.net does.
 * A GraphQL-only host would never pass the gateway check. Each one must
 * also be listed in the extension manifest's host permissions. The
 * build config can't import this package, so keep the two lists in
 * sync by hand.
 */
export const FALLBACK_GATEWAY_URLS: readonly string[] = ["https://ar-io.dev", "https://permagate.io"];

const PRIMARY_GATEWAY_URL = "https://arweave.net";

/**
 * Falls back to arweave.net even if it's unreachable, rather than
 * leave the wallet with no gateway at all. The existing "unreachable"
 * screen handles that case. Never throws and never touches storage.
 * The caller decides whether to save the result, and only does so when
 * no settings exist yet, so an existing gateway choice is never overwritten.
 */
export async function resolveInitialGatewayUrl(fetchImpl: typeof fetch = fetch): Promise<string> {
  try {
    if (await isArweaveGateway(PRIMARY_GATEWAY_URL, fetchImpl)) {
      return PRIMARY_GATEWAY_URL;
    }
    for (const candidate of FALLBACK_GATEWAY_URLS) {
      if (await isArweaveGateway(candidate, fetchImpl)) {
        return candidate;
      }
    }
    return PRIMARY_GATEWAY_URL;
  } catch {
    return PRIMARY_GATEWAY_URL;
  }
}
