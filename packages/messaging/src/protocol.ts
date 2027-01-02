import type {
  ActiveSite,
  AirgapMode,
  AirgapModeChange,
  AirgapSignRequest,
  AirgapSignReview,
  ActivityPage,
  Announcement,
  ListedApp,
  ReviewMoment,
  Collectible,
  CollectibleSendDraft,
  CollectibleSendRequest,
  Reference,
  NameTargetDraft,
  NameTargetRequest,
  ApprovalRequest,
  Contact,
  RecipientAssessment,
  TransferFeeQuote,
  FileDownloadResult,
  Grant,
  HardwareDevice,
  HardwareWalletMethod,
  InviteUnlock,
  JWKInterface,
  WalletSource,
  LockSettings,
  BackupStatus,
  PasskeyStatus,
  DisplayCurrency,
  DisplaySettings,
  PriceTicker,
  NetworkSettings,
  PermissionType,
  PointsMembership,
  PointsSharePrompt,
  PointsScores,
  PortfolioHistory,
  PortfolioHistoryRange,
  PortfolioScope,
  ScanStats,
  TokenPriceHistory,
  SecurityPhrase,
  ThemeSettings,
  PendingTransfer,
  TokenBalance,
  TokenPrice,
  TransferDraft,
  WalletState,
  WalletSummary,
  Winston,
} from "@gleam/core";
import type { ProviderSurfaceMethod } from "./page-protocol";
import type { SiteAttestResponse } from "./site-protocol";

export type AttestationCheck = { ok: true } | { ok: false; error: string };

export interface ApprovalShown {
  shown: "scanAttestation";
  result: SiteAttestResponse;
}

/**
 * `@webext-core/messaging`'s `defineExtensionMessaging<ProtocolMap>()`
 * turns this into typed `sendMessage`/`onMessage` pairs.
 */
export interface ProtocolMap {
  // wallet lifecycle
  createWallet(req: { name: string; password: string }): WalletSummary;
  /** `source` records how a recovery phrase made the key. Never the phrase. */
  importWallet(req: { jwk: JWKInterface; name: string; password: string; source?: WalletSource }): WalletSummary;
  /** `publicKey` is the base64url public key the device reported. No key material is stored. */
  addHardwareWallet(req: {
    method: HardwareWalletMethod;
    publicKey: string;
    device: HardwareDevice;
    name?: string;
  }): WalletSummary;
  /** Just an address, with no key. It can't sign or connect to sites. */
  addWatchWallet(req: { address: string; name?: string }): WalletSummary;
  deleteWallet(req: { walletId: string }): void;
  renameWallet(req: { walletId: string; name: string }): void;
  switchWallet(req: { walletId: string }): void;
  /**
   * The background decrypts the keyfile and saves it to the user's
   * downloads itself. The plaintext key never crosses messaging. A
   * cancelled or failed download, or a missing `downloads` permission,
   * resolves `ok: false` rather than rejecting.
   */
  downloadKeyfile(req: { walletId: string; password: string }): FileDownloadResult;
  /** Ends a `downloadKeyfile` still waiting for the `downloads` grant. Stops it holding the password. */
  cancelKeyfileDownload(req: { walletId: string }): void;
  lockWallet(): void;
  unlockWallet(req: { password: string }): { unlockedWalletIds: string[] };
  resetAllWallets(): void;
  getPasskeyStatus(): PasskeyStatus;
  /** Asked before creating a passkey. Catches a mistyped password before it leaves an unusable passkey in the user's password manager. */
  checkVaultPassword(req: { password: string }): void;
  /** Rejects when the check itself failed (storage, hashing). That is never a wrong password. */
  probeVaultPassword(req: { password: string }): { opens: boolean };
  enrollPasskey(req: { password: string; credentialId: string; prfSalt: string; prfOutput: string }): void;
  unlockWithPasskey(req: { credentialId: string; prfOutput: string }): { unlockedWalletIds: string[] };
  removePasskey(): void;
  getBackupStatus(): BackupStatus;
  setUpBackup(req: { password: string }): BackupStatus;
  syncBackupNow(): BackupStatus;
  stopBackupSync(): BackupStatus;
  deleteBackup(): BackupStatus;
  findBackup(): { found: boolean; passkeys: { credentialId: string; prfSalt: string }[] };
  /** A wallet whose vault uses a different password is restored but stays locked. */
  restoreBackup(req: { password: string } | { credentialId: string; prfOutput: string }): { unlockedWalletIds: string[] };

  // reads
  /**
   * Counts as auto-lock activity unless `recordActivity` is false. The
   * approval window passes false. A site opens that window, so just
   * loading it isn't the user acting. Only its approve and reject count.
   */
  getState(req?: { recordActivity?: boolean }): WalletState;
  getBalance(req: { address: string }): Winston;
  /**
   * A rough, recipient-less fee quote (drives the compose step's "Max"
   * before a recipient is filled in). Underestimates for a first-seen
   * recipient — see `estimateTransfer`'s own comment.
   */
  getArFee(): Winston;
  /** AR's total supply, in Winston, for the token info tab. */
  getArTotalSupply(): Winston;
  getTokenBalances(req: { address: string }): TokenBalance[];
  /** What each balance read doesn't include yet. See `ReadsHandler.getPendingTransfers`. */
  getPendingTransfers(req: { address: string }): PendingTransfer[];
  /**
   * The AO NFTs `address` holds. Kept apart from `getTokenBalances` so a
   * slow discovery never delays the token list. Popup-only. Answers from
   * the background's per-wallet cache while it is fresh. `refresh`
   * rediscovers.
   */
  getCollectibles(req: { address: string; refresh?: boolean }): Collectible[];
  /** The `reference@1.0` messages `address` controls, with their updates. Popup-only. Read fresh each time. */
  getReferences(req: { address: string }): Reference[];
  getWatchedTokens(req: { address: string }): string[];
  /** Resolves a process id's ticker/balance without storing it. */
  previewWatchedToken(req: { address: string; processId: string }): TokenBalance;
  /** The token's decimals for the send review. A legacy token is read again from its `Info`. */
  reviewTokenDecimals(req: { processId: string }): number | null;
  addWatchedToken(req: { address: string; processId: string }): TokenBalance;
  removeWatchedToken(req: { address: string; processId: string }): void;
  getActivity(req: { address: string; cursor?: string }): ActivityPage;
  getConnectedApps(): Grant[];
  /**
   * An empty `series` means both price sources were unavailable. `scope`
   * defaults to `"wallet"`, the wallet at `address` (refused if it isn't
   * stored) or the active wallet if none is given. `"all"` totals every
   * stored wallet.
   */
  getPortfolioHistory(req: { range: PortfolioHistoryRange; address?: string; scope?: PortfolioScope; currency: DisplayCurrency }): PortfolioHistory;
  /**
   * Covers every token in `core/pricing`'s default registry (AR, AO). A
   * token whose price couldn't be computed comes back with `price: null`,
   * never a fake `0`. A token outside the registry has an entry only when
   * named in `processIds`.
   */
  getTokenPrices(req: { currency: DisplayCurrency; processIds?: string[] }): TokenPrice[];
  /** `processId` is `null` for AR. A range the sources can't serve comes back with `series: []`. */
  getTokenPriceHistory(req: { processId: string | null; range: PortfolioHistoryRange; currency: DisplayCurrency }): TokenPriceHistory;
  getLockSettings(): LockSettings;
  getAirgapMode(): AirgapMode;
  getNetworkSettings(): NetworkSettings;
  /** Not page-originated. Only trusted extension UI calls this directly; it never goes through `providerCall`. */
  getThemePreference(): ThemeSettings;
  getDisplaySettings(): DisplaySettings;
  getPriceTicker(): PriceTicker;
  /** Readable while locked. The unlock screen shows it before the password is typed. */
  getSecurityPhrase(): SecurityPhrase | null;
  listContacts(): Contact[];
  listBrowserSites(): {
    saved: string[];
    recent: string[];
    icons: Record<string, string>;
    history: { url: string; title: string; at: number }[];
  };

  // actions
  /** `TransferDraft` carries `walletId` directly. Signing reads the decrypted key from the unlocked-session cache, not a password on the request. */
  estimateTransfer(req: TransferDraft): TransferFeeQuote;
  assessRecipient(req: { walletId: string; recipient: string }): RecipientAssessment;
  submitTransfer(req: TransferDraft): { txId: string };
  estimateCollectibleSend(req: CollectibleSendDraft): TransferFeeQuote;
  sendCollectible(req: CollectibleSendRequest): { txId: string };
  estimateNameTarget(req: NameTargetDraft): TransferFeeQuote;
  setNameTarget(req: NameTargetRequest): { txId: string };

  // approvals
  getApproval(req: { requestId: string }): ApprovalRequest;
  /** The whole text of data the approval preview shows only the start of. `index` picks a data item. */
  getApprovalData(req: { requestId: string; index?: number }): { text: string | null };
  /**
   * Throws when an approved request fails (locked wallet, network error).
   * The dApp is rejected with the same error either way. A hardware
   * wallet's approved request isn't finished here. It comes back with
   * `device` set to its unsigned payloads, and the window answers with
   * `submitDeviceSignature`. A scan attestation comes back as
   * `ApprovalShown`, and its window stays open to show it.
   */
  resolveApproval(req: { requestId: string; approved: boolean }): ApprovalRequest | ApprovalShown | void;
  /**
   * Base64url, one per `device.payloads` entry, in order. Each is checked
   * against the wallet's stored public key first. A bad one throws and
   * leaves the request waiting, so the user can sign again.
   */
  submitDeviceSignature(req: { requestId: string; signatures: string[] }): ApprovalShown | void;
  /** A dry run against the points API, asked before the signature. `error` says what to do next. */
  checkScanAttestation(req: { requestId: string }): AttestationCheck;
  /** Heartbeat while the window talks to the device. Pushes the timeout back, up to the request's device cap. */
  deviceActivity(req: { requestId: string }): { deadline: number };

  // settings
  setNetworkSettings(req: NetworkSettings): void;
  setLockSettings(req: LockSettings): void;
  /** Turning it off checks the password against the vault first and rejects a wrong one. */
  setAirgapMode(req: AirgapModeChange): void;
  /** Reads a scanned Airgap mode request and keeps it for `signAirgapRequest`. Rejects one this wallet can't sign. */
  prepareAirgapRequest(req: AirgapSignRequest): AirgapSignReview;
  /** Signs the kept request once. Returns its base64url signature. */
  signAirgapRequest(req: { id: string }): { signature: string };
  discardAirgapRequest(req: { id: string }): void;
  setThemePreference(req: ThemeSettings): void;
  setDisplaySettings(req: DisplaySettings): void;
  setPriceTicker(req: { ticker: PriceTicker }): void;
  /** Rejects a phrase `readSecurityPhrase` wouldn't accept back. */
  setSecurityPhrase(req: SecurityPhrase): void;
  revokeGrant(req: { origin: string }): void;
  /**
   * Matches `address` by exact case. Saving over an address already in
   * the list replaces its name instead of adding a duplicate. `name` is
   * trimmed and must be 1 to 32 characters.
   */
  saveContact(req: { address: string; name: string }): Contact;
  deleteContact(req: { address: string }): void;
  /** Saves the origin of an http(s) `url`. Saving it again moves it to the top. */
  saveBrowserSite(req: { url: string; icon?: string }): void;
  removeBrowserSite(req: { origin: string }): void;
  /** Keeps the 10 most recent origins, one entry per origin, and the page in history. */
  recordRecentSite(req: { url: string; title?: string }): void;
  /** Clears the recent sites and the page history. */
  clearRecentSites(): void;

  /**
   * Opts a wallet into Gleam Points (POINTS.md § Identity). The wallet
   * signs a register payload binding it to this install's device key. The
   * wallet must be unlocked. `inviteCode` is a hand-typed code. Without
   * one, this falls back to a code the site handed over on install, if any.
   */
  joinPoints(req: { walletId: string; inviteCode?: string }): PointsMembership;
  /** Deletes the wallet's points data on the server and forgets its membership here. The wallet must be unlocked. */
  leavePoints(req: { walletId: string }): void;
  getPointsMemberships(): Record<string, PointsMembership>;
  /** This install's wallets' standing from the points API. Null before any wallet joins. */
  getPointsScores(): PointsScores | null;
  /** The install-time invite redemption. Null if no code has been redeemed yet. */
  getPointsInviteUnlock(): InviteUnlock | null;
  /**
   * Redeems a hand-typed invite code with this install's device key (the
   * Founding gate). Skips the request once the install is unlocked.
   */
  redeemPointsInvite(req: { code: string }): InviteUnlock;
  /**
   * The member invite code the claim step will apply. Null otherwise. A
   * drop code with no referrer is never returned.
   */
  getPointsPendingInvite(): string | null;
  /** Ids of wallets whose founding reveal was already shown. */
  getPointsRevealSeen(): string[];
  markPointsRevealSeen(req: { walletId: string }): void;
  /** Wallets whose claim step is still waiting for Claim or Not now. */
  getPointsClaimPending(): string[];
  setPointsClaimPending(req: { walletId: string; pending: boolean }): void;
  /** The named share prompts each wallet has dismissed or acted on, keyed by wallet id. */
  getPointsShareSeen(): Record<string, PointsSharePrompt[]>;
  markPointsShareSeen(req: { walletId: string; prompt: PointsSharePrompt }): void;
  /**
   * The seat count each member wallet has been shown, keyed by wallet id.
   * A wallet is absent until the points API has reported its seats. A
   * count above this one is a new invite (journey F) and puts a dot on
   * the toolbar icon until it is marked seen.
   */
  getPointsSeatsSeen(): Record<string, number>;
  /** Records that the member has seen `seats` invites. Clears the toolbar dot once no wallet has a newer count. */
  markPointsSeatsSeen(req: { walletId: string; seats: number }): void;

  /** Drops malformed entries and links off the host allowlist. Any failure yields an empty list. */
  getAnnouncements(): Announcement[];
  /** The site's dApp list, cached for a day. Empty when none has been read yet. */
  getAppList(): ListedApp[];
  /**
   * The newer release this install should move to, from the site's
   * `latest.json`. Null when it is current, its shell isn't listed, or
   * the file can't be read.
   */
  getAvailableUpdate(): string | null;
  /**
   * The running release's community scan count and paid places left, from
   * the points API. Null when they can't be read.
   */
  getScanStats(): ScanStats | null;
  getDismissedAnnouncements(): string[];
  dismissAnnouncement(req: { id: string }): void;
  /**
   * The moment to ask for a store review after. Null once asked, or
   * before one has happened. `since` is when the popup opened. A moment
   * from the current visit waits for the next one.
   */
  getReviewPrompt(req: { since: number }): ReviewMoment | null;
  finishReviewPrompt(): void;
  getTermsAccepted(): boolean;
  acceptTerms(): void;

  // the site in the active tab
  /** Null unless the active tab is an http(s) page. */
  getActiveSite(): ActiveSite | null;
  /**
   * Grants `origin` from the popup. Its page then uses Gleam instead of
   * the other installed wallet, and the active tab reloads if it shows
   * that origin. The user picks `permissions` in the popup. A later
   * `connect()` asking for more still prompts for the rest. Needs a wallet.
   */
  useGleamOnSite(req: { origin: string; permissions: PermissionType[] }): void;
  /** Revokes the grant and hands the site back to the other wallet. Reloads the active tab if it shows `origin`. */
  stopGleamOnSite(req: { origin: string }): void;
  dismissSiteSuggestion(req: { origin: string }): void;

  /** Content script only. Like `providerCall`, the origin comes from Chrome's sender info. */
  getSiteWalletMode(): { useGleam: boolean };
  /** Content script only. Relays a `PageOtherWalletEnvelope` for the sending tab. */
  reportOtherWallet(req: { walletName: string; used: boolean; permissions?: string[] }): void;
  /** The content script drops a push for any other origin, same as `providerEvent`. A tab can navigate between the background's tab query and the send. */
  siteWalletMode(req: { origin: string; useGleam: boolean }): void;

  /**
   * The single relay point for every page-originated provider call
   * (`page-protocol.ts`'s surface methods). The request carries no
   * origin. The background reads it from Chrome's sender info for the
   * content script's frame. Neither a page nor a compromised content
   * script can claim to be another site. This is the one choke point the
   * dispatcher checks against the provider method list. Nothing else in
   * this map is reachable this way: approvals and key methods such as
   * `createWallet` are only ever called directly, by their own trusted
   * senders.
   */
  providerCall(req: { method: ProviderSurfaceMethod; params: unknown }): unknown;

  /**
   * Background sends this directly to a specific tab, never broadcast to
   * every tab. The caller enforces access control by only choosing tabs
   * whose origin holds an active grant. `origin` is the origin the event
   * is for. A tab can navigate between the runtime's tab query and the
   * send. The receiving side drops an event meant for another origin.
   */
  providerEvent(req: { origin: string; event: string; data: unknown }): void;
}
