import {
  readLegacyTokenInfo,
  readTokenStateLogo,
  readTokenBalance,
  type ReadTokenBalanceOptions,
} from "@gleam/core/src/ao/index.ts";
import { z } from "zod";
import { peerFailoverOrder, withPeerFailover } from "@gleam/core/src/ao/peer-failover.ts";
import {
  crossCheckGatewayUrls,
  queryCheckedTokenMetadata,
  tokenLogoUrl,
  type TokenMetadataCheck,
} from "@gleam/core/src/arweave/token-metadata.ts";
import { AO_TOKEN, impersonatesRegisteredToken, isRegisteredProcessId } from "@gleam/core/src/pricing/index.ts";
import { errorMessage } from "@gleam/core";
import type { NetworkSettings, StoragePort, TokenBalance, TokenMetadata } from "@gleam/core";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { readL1NodeUrls } from "../peers";
import { WATCHED_PROCESS_IDS_KEY_PREFIX } from "../storage-keys";
import { stringList } from "../guards";
import { updateStored } from "../storage-update";
import { schemaGuard } from "../schema-guard";

export const TOKEN_METADATA_KEY_PREFIX = "local:tokenMetadata:";
export const HIDDEN_PROCESS_IDS_KEY_PREFIX = "local:hiddenProcessIds:";
export const DISCOVERED_TOKENS_KEY_PREFIX = "local:discoveredTokens:";

/** Always listed, whatever the watch list holds. */
export const DEFAULT_AO_PROCESS_ID = AO_TOKEN.processId as string;

export const AO_TOKEN_METADATA: TokenMetadata = {
  processId: DEFAULT_AO_PROCESS_ID,
  transport: "mu",
  assetClass: null,
  denomination: 12,
  ticker: AO_TOKEN.ticker,
  name: AO_TOKEN.name,
  description: null,
  logo: null,
  totalSupply: null,
};


function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function tokenIdentity(
  address: string,
  metadata: TokenMetadata,
  source: NonNullable<TokenBalance["source"]>,
  gatewayUrl: string,
): Omit<TokenBalance, "quantity"> {
  const logoUrl = tokenLogoUrl(gatewayUrl, metadata.logo);
  const { totalSupply, description } = metadata;
  return {
    address,
    processId: metadata.processId,
    ticker: metadata.ticker ?? metadata.processId,
    denomination: metadata.denomination ?? 0,
    name: metadata.name,
    source,
    ...(logoUrl ? { logoUrl } : {}),
    // A token that mints later spawns with a supply of 0, which isn't its supply.
    ...(totalSupply !== null && /^\d+$/.test(totalSupply) && BigInt(totalSupply) > 0n ? { totalSupply } : {}),
    ...(description?.trim() ? { description: description.trim() } : {}),
    // A process may name itself anything, so a registered token's name is shown as a lookalike.
    ...(!isRegisteredProcessId(metadata.processId) &&
    impersonatesRegisteredToken({ ticker: metadata.ticker, name: metadata.name })
      ? { lookalike: true as const }
      : {}),
  };
}

const nullableString = z.string().nullable();

export const isValidTokenMetadata = schemaGuard<TokenMetadata>(
  z.object({
    processId: z.string(),
    transport: z.enum(["l1", "mu"]),
    assetClass: z.enum(["fungible", "unique"]).nullable(),
    denomination: z.number().lt(100).nullable(),
    ticker: nullableString,
    name: nullableString,
    description: nullableString,
    logo: nullableString,
    totalSupply: nullableString,
  }),
);

export interface DiscoveredTokensCache {
  savedAt: number;
  processIds: string[];
}

export const isDiscoveredTokensCache = schemaGuard<DiscoveredTokensCache>(
  z.object({ savedAt: z.number(), processIds: z.array(z.string()) }),
);

/** An L1 token reads the peer only as a last resort after the gateway and L1 nodes, so it gets one pass, not failover. */
export async function readBalance(
  storage: StoragePort,
  settings: NetworkSettings,
  options: Omit<ReadTokenBalanceOptions, "gatewayUrl" | "peerUrl">,
): Promise<string> {
  const peers = peerFailoverOrder(settings);
  const l1NodeUrls = options.transport === "l1" ? await readL1NodeUrls(storage) : undefined;
  const read = (peerUrl: string | null) =>
    readTokenBalance({ ...options, gatewayUrl: settings.gatewayUrl, peerUrl, ...(l1NodeUrls ? { l1NodeUrls } : {}) });
  if (peers.length === 0 || options.transport === "l1") return read(settings.activePeerUrl);
  return withPeerFailover(peers, read);
}

export async function loadWatchedProcessIds(storage: StoragePort, address: string): Promise<string[]> {
  return stringList(await storage.get<unknown>(`${WATCHED_PROCESS_IDS_KEY_PREFIX}${address}`));
}

export async function loadHiddenProcessIds(storage: StoragePort, address: string): Promise<string[]> {
  return stringList(await storage.get<unknown>(`${HIDDEN_PROCESS_IDS_KEY_PREFIX}${address}`));
}

/** Cached by process id once complete; a review reads `Info` decimals again (`loadTokenMetadataWithFreshDecimals`). */
export async function loadTokenMetadata(storage: StoragePort, processId: string, settings: NetworkSettings): Promise<TokenMetadata> {
  const gatewayUrl = settings.gatewayUrl;
  if (processId === DEFAULT_AO_PROCESS_ID) return AO_TOKEN_METADATA;
  const cacheKey = `${TOKEN_METADATA_KEY_PREFIX}${processId}`;
  const cached = await storage.get<unknown>(cacheKey);
  if (isValidTokenMetadata(cached)) return cached;

  let metadata: TokenMetadata;
  let check: TokenMetadataCheck;
  try {
    ({ metadata, check } = await queryCheckedTokenMetadata(processId, gatewayUrl, crossCheckGatewayUrls(gatewayUrl)));
  } catch (error) {
    const message = errorMessage(error);
    throw new Error(
      message.startsWith("No spawn transaction")
        ? userErrorMessage("tokenNotIndexed")
        : userErrorMessage("tokenLookupUnreachable", { host: hostOf(gatewayUrl) }),
    );
  }
  // Gateways disagreeing on decimals leaves them unknown (amounts show unscaled), and uncached, so asked again next time.
  if (check === "disagreed") return metadata;
  if (metadata.transport === "mu" && (metadata.ticker === null || metadata.denomination === null)) {
    try {
      const info = await readLegacyTokenInfo(processId);
      metadata = {
        ...metadata,
        ticker: info.ticker ?? metadata.ticker,
        name: info.name ?? metadata.name,
        // Only set from Info when gateways agreed the spawn tags carry none; unconfirmed decimals stay unknown either way.
        denomination: metadata.denomination ?? (check === "agreed" ? (info.denomination ?? null) : null),
        logo: info.logo ?? metadata.logo,
      };
    } catch {
      return metadata;
    }
  }
  if (metadata.logo === null && metadata.assetClass !== "unique") {
    // arweave-scheduler tokens serve state from the gateway's node, legacy ones from the peer.
    const stateHost = metadata.transport === "l1" ? gatewayUrl : settings.activePeerUrl;
    try {
      if (stateHost === null) return metadata;
      metadata = { ...metadata, logo: await readTokenStateLogo(processId, stateHost) };
    } catch {
      return metadata;
    }
  }
  if (check === "unconfirmed") return metadata;
  // A cache fill: the value comes from the network, not from what was stored.
  // eslint-disable-next-line gleam/no-storage-read-modify-write
  await storage.set(cacheKey, metadata);
  return metadata;
}

/** A token's owner can change decimals by upgrading its Lua; a failed read keeps the cached value. Only gateways that agree the spawn tags carry none let `Info` set them, so one gateway can't hand the scale to a single `Info` reply. */
export async function loadTokenMetadataWithFreshDecimals(
  storage: StoragePort,
  processId: string,
  settings: NetworkSettings,
): Promise<TokenMetadata> {
  const cached = await loadTokenMetadata(storage, processId, settings);
  if (processId === DEFAULT_AO_PROCESS_ID || cached.transport !== "mu" || cached.denomination === null) return cached;
  let denomination: number | null;
  try {
    const [{ metadata: spawn, check }, info] = await Promise.all([
      queryCheckedTokenMetadata(processId, settings.gatewayUrl, crossCheckGatewayUrls(settings.gatewayUrl)),
      readLegacyTokenInfo(processId),
    ]);
    if (check !== "agreed") return cached;
    if (spawn.denomination !== null) {
      // Spawn tags and Info each name a scale; when they differ the amount shows unscaled rather than at either one.
      return info.denomination === null || info.denomination === spawn.denomination ? cached : { ...cached, denomination: null };
    }
    denomination = info.denomination;
  } catch {
    return cached;
  }
  if (denomination === cached.denomination) return cached;
  const fresh = { ...cached, denomination };
  await updateStored(storage, `${TOKEN_METADATA_KEY_PREFIX}${processId}`, (stored) =>
    isValidTokenMetadata(stored) ? { ...stored, denomination } : undefined,
  );
  return fresh;
}

export async function tryTokenMetadata(storage: StoragePort, processId: string, settings: NetworkSettings): Promise<TokenMetadata | null> {
  try {
    return await loadTokenMetadata(storage, processId, settings);
  } catch {
    return null;
  }
}

/** A failed read marks only this row unavailable, rather than failing every other token's balance too. */
export async function tokenRow(
  storage: StoragePort,
  address: string,
  processId: string,
  settings: NetworkSettings,
  source: NonNullable<TokenBalance["source"]>,
): Promise<TokenBalance> {
  const metadata = await tryTokenMetadata(storage, processId, settings);
  if (metadata === null) {
    return {
      address,
      processId,
      ticker: processId,
      denomination: 0,
      name: null,
      quantity: "0",
      available: false,
      unavailableReason: userErrorMessage("tokenDetailsUnavailable"),
      source,
    };
  }
  const identity = tokenIdentity(address, metadata, source, settings.gatewayUrl);
  try {
    const quantity = await readBalance(storage, settings, {
      processId,
      address,
      transport: metadata.transport,
      label: identity.ticker === processId ? "token" : identity.ticker,
    });
    if (metadata.denomination === null) {
      return { ...identity, quantity, available: false, unavailableReason: userErrorMessage("tokenNoDecimals") };
    }
    return { ...identity, quantity };
  } catch (error) {
    return {
      ...identity,
      quantity: "0",
      available: false,
      unavailableReason: errorMessage(error),
    };
  }
}
