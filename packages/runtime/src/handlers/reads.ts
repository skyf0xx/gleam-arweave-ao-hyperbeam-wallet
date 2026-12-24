import { discoverReferences, discoverTokens, type DiscoverTokensOptions } from "@gleam/core/src/ao/index.ts";
import { copiesRegisteredToken, isRegisteredProcessId } from "@gleam/core/src/pricing/index.ts";
import { getBalance as getArBalance } from "@gleam/core/src/arweave/balance.ts";
import { getArTotalSupply } from "@gleam/core/src/arweave/total-supply.ts";
import { POINTS_API_URL, isArweaveId } from "@gleam/core";
import { updateStored } from "../storage-update";
import { mergeDiscoveredPeers, readDismissedPeers, readExtraPeerUrls } from "../peers";
import type {
  ActivityEntry,
  ActivityPage,
  Collectible,
  DisplayCurrency,
  NetworkSettings,
  PendingTransfer,
  PortfolioHistory,
  PortfolioHistoryRange,
  PortfolioScope,
  Reference,
  StoragePort,
  TokenBalance,
  TokenBalanceRequest,
  TokenBalanceResult,
  TokenMetadata,
  TokenPrice,
  TokenPriceHistory,
  TokenTransport,
  UserToken,
  UserTokensOptions,
  UserTokensResult,
  Winston,
} from "@gleam/core";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { loadActivityLog, loadNetworkSettings as loadStoredNetworkSettings } from "../stored-data";
import { WATCHED_PROCESS_IDS_KEY_PREFIX } from "../storage-keys";
import { stringList, withFallbackAfter } from "../guards";
import { ActivityReads } from "./activity-reads";
import { CollectiblesReads } from "./collectibles-reads";
import { PriceReads } from "./price-reads";
import {
  DEFAULT_AO_PROCESS_ID,
  DISCOVERED_TOKENS_KEY_PREFIX,
  HIDDEN_PROCESS_IDS_KEY_PREFIX,
  isDiscoveredTokensCache,
  loadHiddenProcessIds,
  loadTokenMetadata,
  loadTokenMetadataWithFreshDecimals,
  loadWatchedProcessIds,
  readBalance,
  tokenRow,
  type DiscoveredTokensCache,
} from "./token-reads";

// A received token should show up within a minute; a popup open inside this window reuses the last result.
const DISCOVERED_TOKENS_TTL_MS = 60 * 1000;
// Long enough for the L1 scans on a slow gateway; past it, balances return with the last list.
const DISCOVERY_WAIT_MS = 8_000;

export class ReadsHandler {
  private readonly discoveryInFlight = new Map<string, Promise<string[]>>();
  private readonly collectibles: CollectiblesReads;
  private readonly activity: ActivityReads;
  private readonly prices: PriceReads;

  constructor(
    private readonly storage: StoragePort,
    pricesApiUrl: string = POINTS_API_URL,
    private readonly discover: (options: DiscoverTokensOptions) => Promise<TokenMetadata[]> = discoverTokens,
  ) {
    const loadSettings = () => this.loadNetworkSettings();
    this.collectibles = new CollectiblesReads(storage, loadSettings);
    this.activity = new ActivityReads(storage, loadSettings, this.collectibles);
    this.prices = new PriceReads(storage, pricesApiUrl, loadSettings, () => this.loadTrackedAddresses());
  }

  /** Merged on every read, never written back, so the stored settings stay exactly as the user saved them. */
  async loadNetworkSettings(): Promise<NetworkSettings> {
    return mergeDiscoveredPeers(
      await loadStoredNetworkSettings(this.storage),
      await readExtraPeerUrls(this.storage),
      await readDismissedPeers(this.storage),
    );
  }

  async getNetworkSettings(): Promise<NetworkSettings> {
    return this.loadNetworkSettings();
  }

  async loadActivityLog(address: string): Promise<ActivityEntry[]> {
    return loadActivityLog(this.storage, address);
  }

  async loadWatchedProcessIds(address: string): Promise<string[]> {
    return loadWatchedProcessIds(this.storage, address);
  }

  cachedNameLabel(req: { address: string; id: string }): Promise<string | null> {
    return this.collectibles.cachedNameLabel(req);
  }

  getCollectibles(req: { address: string; refresh?: boolean }): Promise<Collectible[]> {
    return this.collectibles.get(req);
  }

  async getReferences(req: { address: string }): Promise<Reference[]> {
    const { gatewayUrl } = await this.loadNetworkSettings();
    return discoverReferences({ address: req.address, gatewayUrl });
  }

  forgetCollectible(req: { address: string; id: string }): Promise<void> {
    return this.collectibles.forget(req);
  }

  setCachedNameTarget(req: { address: string; id: string; target: string }): Promise<void> {
    return this.collectibles.setCachedNameTarget(req);
  }

  async getWatchedTokens(req: { address: string }): Promise<string[]> {
    return this.loadWatchedProcessIds(req.address);
  }

  /** Past the TTL, waits (capped at `DISCOVERY_WAIT_MS`) for the refresh's first results, so a newly received token shows on this read. */
  private async discoveredProcessIds(address: string, settings: NetworkSettings): Promise<string[]> {
    const key = `${DISCOVERED_TOKENS_KEY_PREFIX}${address}`;
    const raw = await this.storage.get<unknown>(key);
    const cached = isDiscoveredTokensCache(raw) ? raw : null;
    if (cached && Date.now() - cached.savedAt < DISCOVERED_TOKENS_TTL_MS) return cached.processIds;

    // A token missing from this run may just be behind a flaky scan, so earlier finds are kept here; one the wallet no longer holds drops out on its zero balance.
    const keep = async (found: TokenMetadata[]): Promise<string[]> =>
      [...new Set([...found.map((metadata) => metadata.processId), ...(cached?.processIds ?? [])])];

    let running = this.discoveryInFlight.get(address);
    if (!running) {
      let publishEarly: (processIds: string[]) => void = () => {};
      const early = new Promise<string[]>((resolve) => {
        publishEarly = resolve;
      });
      const done = (async () => {
        try {
          const found = await this.discover({
            address,
            gatewayUrl: settings.gatewayUrl,
            onL1Tokens: async (tokens) => {
              const processIds = await keep(tokens);
              // Not stamped as fresh: the Credit-Notice scan hasn't reported yet.
              // eslint-disable-next-line gleam/no-storage-read-modify-write -- discoveryInFlight runs one discovery per wallet at a time
              await this.storage.set<DiscoveredTokensCache>(key, { savedAt: cached?.savedAt ?? 0, processIds });
              publishEarly(processIds);
            },
          });
          const processIds = await keep(found);
          // eslint-disable-next-line gleam/no-storage-read-modify-write -- as above
          await this.storage.set<DiscoveredTokensCache>(key, { savedAt: Date.now(), processIds });
          return processIds;
        } catch (error) {
          console.warn(`Token discovery for "${address}" failed:`, error);
          return cached?.processIds ?? [];
        } finally {
          this.discoveryInFlight.delete(address);
        }
      })();
      running = Promise.race([early, done]);
      this.discoveryInFlight.set(address, running);
    }
    return withFallbackAfter(running, DISCOVERY_WAIT_MS, cached?.processIds ?? []);
  }

  /** A token whose balance can't be read right now still previews (as unavailable, with the reason) and can still be added. */
  async previewWatchedToken(req: { address: string; processId: string }): Promise<TokenBalance> {
    if (req.processId.trim() === req.address) throw new Error(userErrorMessage("tokenIsOwnAddress"));
    return this.resolveWatchedToken(req);
  }

  /**
   * `previewWatchedToken` for a dApp's `addToken`, where the user's own
   * address must fail exactly as any other id that isn't a token does: a
   * site without `ACCESS_ADDRESS` could otherwise test candidate addresses
   * against the answer.
   */
  async resolveWatchedToken(req: { address: string; processId: string }): Promise<TokenBalance> {
    const processId = req.processId.trim();
    if (processId.length === 0) throw new Error(userErrorMessage("tokenPasteId"));
    if (!isArweaveId(processId)) {
      throw new Error(
        userErrorMessage("tokenBadId"),
      );
    }
    const settings = await this.loadNetworkSettings();
    const metadata = await loadTokenMetadata(this.storage, processId, settings);
    if (metadata.assetClass === "unique") {
      throw new Error(userErrorMessage("tokenIsCollectible"));
    }
    if (metadata.ticker === null && metadata.name === null) {
      throw new Error(userErrorMessage("tokenNoIdentity"));
    }
    return tokenRow(this.storage, req.address, processId, settings, "watched");
  }

  /**
   * Re-resolves rather than trusting a client-supplied preview, and refuses a process whose ticker or name
   * copies a registered token's, unless it is that token — the same filter `getTokenBalances` applies
   * to discovered tokens. Both add paths (a dApp's `addToken` approval and the manual paste flow) funnel through here.
   * A lookalike the script rule catches is added with its `lookalike` flag.
   */
  async addWatchedToken(req: { address: string; processId: string }): Promise<TokenBalance> {
    const resolved = await this.previewWatchedToken(req);
    const processId = resolved.processId;

    if (!isRegisteredProcessId(processId) && copiesRegisteredToken({ ticker: resolved.ticker, name: resolved.name })) {
      throw new Error(userErrorMessage("tokenImpersonatesRegistered"));
    }

    if (processId !== DEFAULT_AO_PROCESS_ID) {
      await updateStored(this.storage, `${WATCHED_PROCESS_IDS_KEY_PREFIX}${req.address}`, (raw) => {
        const existing = stringList(raw);
        return existing.includes(processId) ? undefined : [...existing, processId];
      });
    }
    await updateStored(this.storage, `${HIDDEN_PROCESS_IDS_KEY_PREFIX}${req.address}`, (raw) => {
      const hidden = stringList(raw);
      return hidden.includes(processId) ? hidden.filter((id) => id !== processId) : undefined;
    });
    return resolved;
  }

  /** The AO token counts as added: it is always listed without being stored. */
  async isTokenAdded(req: { address: string; processId: string }): Promise<boolean> {
    if (req.processId === DEFAULT_AO_PROCESS_ID) return true;
    return (await this.loadWatchedProcessIds(req.address)).includes(req.processId);
  }

  /** Also hidden, so discovery doesn't bring it straight back; adding it again by id un-hides it. */
  async removeWatchedToken(req: { address: string; processId: string }): Promise<void> {
    if (req.processId === DEFAULT_AO_PROCESS_ID) return;
    await updateStored(this.storage, `${WATCHED_PROCESS_IDS_KEY_PREFIX}${req.address}`, (raw) => {
      const existing = stringList(raw);
      const next = existing.filter((id) => id !== req.processId);
      return next.length !== existing.length ? next : undefined;
    });
    await updateStored(this.storage, `${HIDDEN_PROCESS_IDS_KEY_PREFIX}${req.address}`, (raw) => {
      const hidden = stringList(raw);
      return hidden.includes(req.processId) ? undefined : [...hidden, req.processId];
    });
  }

  async getBalance(req: { address: string }): Promise<Winston> {
    const settings = await this.loadNetworkSettings();
    return getArBalance(req.address, settings.gatewayUrl);
  }

  async getArTotalSupply(): Promise<Winston> {
    const settings = await this.loadNetworkSettings();
    return getArTotalSupply(settings.gatewayUrl);
  }

  /**
   * Anyone can make a process that credits a wallet, so a discovered token's ticker, name and balance are the
   * stranger's claims: listed only while it holds a readable, positive balance, never when it copies a
   * registry token, and always marked `"discovered"` so the popup groups it as unverified and never prices it.
   * A lookalike the script rule catches is listed with its `lookalike` flag.
   */
  async getTokenBalances(req: { address: string }): Promise<TokenBalance[]> {
    const settings = await this.loadNetworkSettings();
    const [watched, hidden] = await Promise.all([
      this.loadWatchedProcessIds(req.address),
      loadHiddenProcessIds(this.storage, req.address),
    ]);
    const baseIds = [...new Set([DEFAULT_AO_PROCESS_ID, ...watched])];
    const skip = new Set([...baseIds, ...hidden]);

    const [base, discovered] = await Promise.all([
      Promise.all(
        baseIds.map((processId) =>
          tokenRow(this.storage, req.address, processId, settings, processId === DEFAULT_AO_PROCESS_ID ? "default" : "watched"),
        ),
      ),
      this.discoveredProcessIds(req.address, settings).then((ids) =>
        Promise.all(
          ids.filter((id) => !skip.has(id)).map((id) => tokenRow(this.storage, req.address, id, settings, "discovered")),
        ),
      ),
    ]);
    const kept = discovered.filter(
      (row) =>
        row.available !== false &&
        /^\d+$/.test(row.quantity) &&
        BigInt(row.quantity) > 0n &&
        !copiesRegisteredToken({ ticker: row.ticker, name: row.name }),
    );
    return [...base, ...kept];
  }

  /** A balance that can't be read is a thrown error, never a fabricated `"0"`. */
  async tokenBalance(req: { address: string } & TokenBalanceRequest): Promise<TokenBalanceResult> {
    const settings = await this.loadNetworkSettings();
    const metadata = await loadTokenMetadata(this.storage, req.id, settings);
    return readBalance(this.storage, settings, {
      processId: req.id,
      address: req.address,
      transport: metadata.transport,
      label: metadata.ticker ?? "token",
    });
  }

  /** Read for a review: the token's decimals, with a legacy token's read again from its `Info`. */
  async reviewTokenDecimals(req: { processId: string }): Promise<number | null> {
    const settings = await this.loadNetworkSettings();
    return (await loadTokenMetadataWithFreshDecimals(this.storage, req.processId, settings)).denomination;
  }

  /** Read for a send: whether `processId` takes transfers as L1 transactions. */
  async tokenTransport(req: { processId: string }): Promise<TokenTransport> {
    const settings = await this.loadNetworkSettings();
    return (await loadTokenMetadata(this.storage, req.processId, settings)).transport;
  }

  /** The process-id fallback ticker is dropped rather than passed off as a ticker; an unavailable row reports a `null` balance and no `Denomination`. */
  async userTokens(req: { address: string; options?: UserTokensOptions }): Promise<UserTokensResult> {
    const balances = await this.getTokenBalances({ address: req.address });
    const fetchBalance = req.options?.fetchBalance === true;

    return balances.map((balance): UserToken => {
      const token: UserToken = { processId: balance.processId };
      if (balance.available !== false) token.Denomination = balance.denomination;
      if (balance.name !== null) token.Name = balance.name;
      if (balance.ticker !== balance.processId) token.Ticker = balance.ticker;
      if (fetchBalance) token.balance = balance.available === false ? null : balance.quantity;
      return token;
    });
  }

  getPendingTransfers(req: { address: string }): Promise<PendingTransfer[]> {
    return this.activity.getPendingTransfers(req);
  }

  getActivity(req: { address: string; cursor?: string }): Promise<ActivityPage> {
    return this.activity.getActivity(req);
  }

  promotePendingActivity(address: string): Promise<void> {
    return this.activity.promotePendingActivity(address);
  }

  loadTrackedAddresses(): Promise<string[]> {
    return this.activity.loadTrackedAddresses();
  }

  getPortfolioHistory(req: {
    range: PortfolioHistoryRange;
    address?: string;
    scope?: PortfolioScope;
    currency?: DisplayCurrency;
  }): Promise<PortfolioHistory> {
    return this.prices.getPortfolioHistory(req);
  }

  getTokenPrices(req: { currency?: DisplayCurrency; processIds?: string[] } = {}): Promise<TokenPrice[]> {
    return this.prices.getTokenPrices(req);
  }

  getTokenPriceHistory(req: {
    processId: string | null;
    range: PortfolioHistoryRange;
    currency?: DisplayCurrency;
  }): Promise<TokenPriceHistory> {
    return this.prices.getTokenPriceHistory(req);
  }
}
