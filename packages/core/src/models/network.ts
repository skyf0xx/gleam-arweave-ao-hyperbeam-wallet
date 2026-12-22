import { isRecord } from "./guards";

export interface HyperBeamPeer {
  url: string;
  enabled: boolean;
}

/** The configured Arweave gateway and list of AO-Core/HyperBEAM peer URLs. */
export interface NetworkSettings {
  gatewayUrl: string;
  peers: HyperBeamPeer[];
  /** URL of the currently active peer, or `null` if none is selected. */
  activePeerUrl: string | null;
  /** Bundler a dApp's `dispatch` call posts data items to. Unset or `null` means the default bundler. */
  bundlerUrl?: string | null;
}

function isValidHyperBeamPeer(value: unknown): value is HyperBeamPeer {
  if (!isRecord(value)) return false;
  const candidate = value;
  return typeof candidate.url === "string" && typeof candidate.enabled === "boolean";
}

export function isValidNetworkSettings(value: unknown): value is NetworkSettings {
  if (!isRecord(value)) return false;
  const candidate = value;
  return (
    typeof candidate.gatewayUrl === "string" &&
    Array.isArray(candidate.peers) &&
    candidate.peers.every(isValidHyperBeamPeer) &&
    (candidate.activePeerUrl === null || typeof candidate.activePeerUrl === "string") &&
    (candidate.bundlerUrl === undefined || candidate.bundlerUrl === null || typeof candidate.bundlerUrl === "string")
  );
}

/**
 * HyperBEAM peers shipped with the wallet so AO balance reads work out
 * of the box, with no setup. These are granted up front in the
 * extension's permissions, listed separately in its build config since
 * that config can't import this package. Keep the two lists in sync by
 * hand. A user-added peer instead goes through a runtime permission request.
 *
 * These peers must never be removable from Network & peers settings,
 * only disabled. Removing one could leave a user with no peer
 * configured at all, which this default exists to prevent.
 */
export const DEFAULT_HYPERBEAM_PEER_URLS: readonly string[] = ["https://state.forward.computer"];

/**
 * Public HyperBEAM nodes merged into the peer list on every settings
 * read. AO reads fail over to these when the active peer is down.
 * Taken from on-chain location records. Each allows requests from any
 * origin, so unlike the default peers, these stay out of the
 * extension's permissions list. Adding a new permission there would
 * disable the extension on update.
 */
export const COMMUNITY_HYPERBEAM_PEER_URLS: readonly string[] = [
  "https://alpha.neo.zephyrdev.xyz",
  "https://charlie.neo2.zephyrdev.xyz",
  "https://hb.randao.net",
  "https://hb.paralithmarkets.com",
  "https://hyperbeam.tylerw.ai",
  "https://hb.apus.network",
  "https://hb.karakutu.xyz",
  "https://mail.mystical.computer",
  "https://tunnel.mystical.computer",
  "https://market-1.mystical.computer",
  "https://market-2.mystical.computer",
  "https://market-3.mystical.computer",
  "https://iloveao.online",
  "https://public-hb.tylerw.ai",
  "https://rng-hb.tylerw.ai",
  "https://hyperbeam.paralithmarkets.com",
  "https://hyperbeam.lldex.com:8443",
  "https://freetunnel.mystical.computer",
  "https://inference.mystical.computer",
];

/**
 * HyperBEAM nodes that compute L1-scheduled processes, each a separate
 * node identity. A gateway's own answer for these processes is
 * unreliable: arweave.net has been seen flipping between a balance and
 * an HTML 404 for the same URL within minutes, and lagging a transfer
 * by many blocks. These nodes allow requests from any origin, so they
 * need no extension permission. Peer discovery adds more nodes that
 * pass a canary check; this list is just the starting seed.
 */
export const L1_TOKEN_NODE_URLS: readonly string[] = [
  "https://alpha.neo.zephyrdev.xyz",
  "https://charlie.neo2.zephyrdev.xyz",
  "https://hb.arweave.net",
  "https://up.arweave.net",
];

/**
 * A long-lived L1-scheduled token, used to test a node. A node that
 * can answer its current slot computes these processes; one that only
 * follows some processes can't, and couldn't serve most tokens either.
 */
export const L1_CANARY_PROCESS_ID = "hmW7EXCHRzfC6YAE8FKInptdS8-6BOl3fxjZfxmAOpY";

/** The bundler that `dispatch` items are posted to by default. Also listed in the extension's permissions config. */
export const DEFAULT_BUNDLER_URL = "https://up.arweave.net";

/** The bundler `dispatch` uses under these settings. */
export function bundlerUrlOf(settings: Pick<NetworkSettings, "bundlerUrl">): string {
  return settings.bundlerUrl || DEFAULT_BUNDLER_URL;
}

/**
 * The block explorer used everywhere a transaction id or address
 * needs an external link, such as activity rows and send success.
 * Kept in one place so every caller builds the same URL.
 */
const EXPLORER_BASE_URL = "https://lunar.arweave.net/#/explorer";

export function explorerUrlFor(idOrAddress: string): string {
  return `${EXPLORER_BASE_URL}/${idOrAddress}`;
}

/**
 * The Gleam Points API. Left out of the extension's permissions list
 * on purpose: the API allows the extension's origin through CORS
 * headers instead. That way adding Points never raised a new
 * permission warning that would have disabled Gleam on update.
 */
export const POINTS_API_URL = "https://api.gleamwallet.app";

/** `url` without trailing slashes. Uses a loop instead of a regex, which would be slow on a long run of slashes. */
export function trimTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") end--;
  return url.slice(0, end);
}
