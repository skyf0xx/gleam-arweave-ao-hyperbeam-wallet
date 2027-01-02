import { z } from "zod";
import {
  type ConnectAppInfo,
  type ProviderMethod,
  ARWEAVE_ID,
  errorMessage,
  type PermissionType,
} from "@gleam/core";
import { hasPointsProofTag, isPointsMessage, isValidInviteCode } from "@gleam/core/src/points/index.ts";
import type { ProtocolMap } from "@gleam/messaging/src/protocol.ts";
import type { CallerTier } from "@gleam/messaging/src/caller.ts";
import { SITE_ATTEST_MESSAGE_TYPE, SITE_ATTEST_STATUS_MESSAGE_TYPE } from "@gleam/messaging/src/site-protocol.ts";
import { attestFailure } from "../handlers/attest-errors";
import {
  readBytes,
  readDataItem,
  readDataItems,
  readEncryptAlgorithm,
  readHashAlgorithm,
  readProcessId,
  readTransaction,
  type ProviderTransaction,
} from "../handlers/provider-params";
import { dappError } from "../dapp-error";
import { isPermissionType } from "../guards";

/**
 * Every method the background answers: who may call it, whether it can
 * open an approval window, and the schema that checks its params before
 * any handler runs. The dispatcher in `create-runtime.ts` reads nothing
 * else to decide whether a call goes through. This table is the privilege
 * boundary to audit.
 *
 * - `extension`: this extension's own pages. Params are typed by `ProtocolMap`.
 * - `contentScript`: a web page's content script, about its own tab. The
 *   origin comes from Chrome's `sender`, never the message body.
 * - `page`: a `window.arweaveWallet` method, relayed through `providerCall`.
 *   Only these are reachable from a web page.
 * - `site`: a message from the Gleam site's own pages over
 *   `externally_connectable` (`SITE_MESSAGES`), never from a dApp.
 */
export type Tier = CallerTier | "page";

type PushMessage = "providerEvent" | "siteWalletMode";

export type BackgroundMessage = Exclude<keyof ProtocolMap, PushMessage>;

export interface ExtensionMethodSpec {
  tier: "extension";
}

export interface ContentScriptMethodSpec<S extends z.ZodType = z.ZodType> {
  tier: "contentScript";
  params: S;
}

export interface PageMethodSpec<S extends z.ZodType = z.ZodType> {
  tier: "page";
  /** Only these methods' handlers get `requestApproval`. The provider waits the approval timeout, not the shorter read timeout. */
  approval: boolean;
  /** Needs an active grant. Only `connect` and `disconnect` don't, since they manage the grant itself. */
  grant: boolean;
  params: S;
}

// `.optional()` comes first. A missing key still reaches the reader to check
// if it's required. `undefined` is an accepted result.
function reader<T>(read: (value: unknown) => T) {
  return z.unknown().optional().transform((value, ctx): T => {
    try {
      return read(value);
    } catch (error) {
      ctx.addIssue({ code: "custom", message: errorMessage(error) });
      return z.NEVER;
    }
  });
}

// A signed Gleam Points payload could register or remove the wallet in Gleam
// Points. A dApp's `signMessage` call is refused before a window opens.
function refusePointsMessage(data: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  if (isPointsMessage(data)) {
    throw new Error(dappError("Gleam refused this request because Gleam Points messages can only be signed from Gleam itself."));
  }
  return data;
}

// A Points proof is a transaction with a `Gleam-Points` tag. Refusing that tag
// keeps a dApp transaction from ever matching one.
function refusePointsProofTag(transaction: ProviderTransaction): ProviderTransaction {
  if (hasPointsProofTag(transaction.tags)) {
    throw new Error(dappError("Gleam refused this transaction because a Gleam-Points tag can only be signed from Gleam itself."));
  }
  return transaction;
}

// Keeps a dApp's app name from breaking the approval screen's layout.
const APP_INFO_NAME_MAX_LENGTH = 64;

// A malformed payload falls back to `null` instead of failing the connect.
// The approval screen then shows the origin instead of an app name.
function readAppInfo(value: unknown): ConnectAppInfo | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as { name?: unknown; logo?: unknown };
  const trimmedName = typeof candidate.name === "string" ? candidate.name.trim() : "";
  const name = trimmedName.length > 0 ? trimmedName.slice(0, APP_INFO_NAME_MAX_LENGTH) : null;
  const logo = typeof candidate.logo === "string" ? candidate.logo : null;
  if (name === null && logo === null) return null;
  return { name, logo };
}

// Unknown permission names are dropped. Asking for none asks for the address.
function readRequestedPermissions(value: unknown): PermissionType[] {
  const requested = Array.isArray(value)
    ? value.filter(isPermissionType)
    : [];
  return requested.length > 0 ? requested : ["ACCESS_ADDRESS"];
}

const TRANSFER_FIELDS_MESSAGE = "transferAoTokens requires token, recipient, and amount.";
const transferField = z.string({ error: TRANSFER_FIELDS_MESSAGE }).min(1, TRANSFER_FIELDS_MESSAGE);
// The approval screen can only render an address and an atomic integer.
// Anything else is refused before a window opens.
const transferAddress = (field: "token" | "recipient", what: string) =>
  transferField.regex(ARWEAVE_ID, `transferAoTokens: ${field} must be ${what} (43 base64url characters).`);
const transferAmount = transferField.regex(
  /^[1-9]\d*$/,
  "transferAoTokens: amount must be a positive whole number in the token's smallest unit.",
);

const NO_PARAMS = z.object({});

function page<S extends z.ZodType, const A extends boolean, const G extends boolean>(spec: {
  approval: A;
  grant: G;
  params: S;
}): PageMethodSpec<S> & { approval: A; grant: G } {
  return { tier: "page", ...spec };
}

export const PAGE_METHODS = {
  connect: page({
    approval: true,
    grant: false,
    params: z.object({
      permissions: reader(readRequestedPermissions),
      appInfo: reader(readAppInfo),
      // Only decides whether a notice shows. The page's own word is enough.
      userGesture: z.boolean().optional().catch(undefined),
    }),
  }),
  disconnect: page({ approval: false, grant: false, params: NO_PARAMS }),
  getPermissions: page({ approval: false, grant: true, params: NO_PARAMS }),
  getActiveAddress: page({ approval: false, grant: true, params: NO_PARAMS }),
  getAllAddresses: page({ approval: false, grant: true, params: NO_PARAMS }),
  getActivePublicKey: page({ approval: false, grant: true, params: NO_PARAMS }),
  getWalletNames: page({ approval: false, grant: true, params: NO_PARAMS }),
  getArweaveConfig: page({ approval: false, grant: true, params: NO_PARAMS }),
  getBalances: page({ approval: false, grant: true, params: NO_PARAMS }),
  sign: page({
    approval: true,
    grant: true,
    params: z.object({ transaction: reader((value) => refusePointsProofTag(readTransaction(value, "sign"))) }),
  }),
  dispatch: page({
    approval: true,
    grant: true,
    params: z.object({ transaction: reader((value) => refusePointsProofTag(readTransaction(value, "dispatch"))) }),
  }),
  encrypt: page({
    approval: true,
    grant: true,
    params: z.object({
      data: reader((value) => readBytes(value, "data", "utf8")),
      options: reader((value) => readEncryptAlgorithm(value, "encrypt")),
    }),
  }),
  decrypt: page({
    approval: true,
    grant: true,
    params: z.object({
      data: reader((value) => readBytes(value, "data", "reject")),
      options: reader((value) => readEncryptAlgorithm(value, "decrypt")),
    }),
  }),
  signMessage: page({
    approval: true,
    grant: true,
    params: z.object({
      data: reader((value) => refusePointsMessage(readBytes(value, "data"))),
      options: reader((value) => readHashAlgorithm(value, "signMessage")),
    }),
  }),
  verifyMessage: page({
    approval: false,
    grant: true,
    params: z.object({
      data: reader((value) => readBytes(value, "data")),
      signature: reader((value) => readBytes(value, "signature", "base64url")),
      // Matches Wander: a missing key defaults to the active wallet's.
      publicKey: z.string({ error: "verifyMessage publicKey must be a string." }).nullish(),
      options: reader((value) => readHashAlgorithm(value, "verifyMessage")),
    }),
  }),
  signDataItem: page({
    approval: true,
    grant: true,
    params: z.object({ dataItem: reader((value) => readDataItem(value, "signDataItem")) }),
  }),
  batchSignDataItem: page({
    approval: true,
    grant: true,
    params: z.object({ dataItems: reader(readDataItems) }),
  }),
  transferAoTokens: page({
    approval: true,
    grant: true,
    params: z.object({
      token: transferAddress("token", "an AO process id"),
      recipient: transferAddress("recipient", "an Arweave address"),
      amount: transferAmount,
    }),
  }),
  tokenBalance: page({
    approval: false,
    grant: true,
    // Becomes a path segment of the HyperBEAM URL.
    params: z.object({ id: reader((value) => readProcessId(value, "tokenBalance")) }),
  }),
  userTokens: page({
    approval: false,
    grant: true,
    params: z.object({
      options: reader((value) => {
        const options = value as { fetchBalance?: unknown } | null | undefined;
        return { fetchBalance: typeof options === "object" && options?.fetchBalance === true };
      }),
    }),
  }),
  isTokenAdded: page({
    approval: false,
    grant: true,
    params: z.object({ id: reader((value) => readProcessId(value, "isTokenAdded")) }),
  }),
  addToken: page({
    approval: true,
    grant: true,
    params: z.object({ id: reader((value) => readProcessId(value, "addToken")) }),
  }),
} as const satisfies Record<ProviderMethod, PageMethodSpec>;

export type ReportOtherWalletParams = z.output<(typeof BACKGROUND_MESSAGES)["reportOtherWallet"]["params"]>;

export type PageParams<M extends ProviderMethod> = z.output<(typeof PAGE_METHODS)[M]["params"]>;

const EXTENSION: ExtensionMethodSpec = { tier: "extension" };

export const BACKGROUND_MESSAGES = {
  createWallet: EXTENSION,
  importWallet: EXTENSION,
  addHardwareWallet: EXTENSION,
  addWatchWallet: EXTENSION,
  deleteWallet: EXTENSION,
  renameWallet: EXTENSION,
  switchWallet: EXTENSION,
  downloadKeyfile: EXTENSION,
  cancelKeyfileDownload: EXTENSION,
  lockWallet: EXTENSION,
  unlockWallet: EXTENSION,
  getPasskeyStatus: EXTENSION,
  checkVaultPassword: EXTENSION,
  probeVaultPassword: EXTENSION,
  enrollPasskey: EXTENSION,
  unlockWithPasskey: EXTENSION,
  removePasskey: EXTENSION,
  getBackupStatus: EXTENSION,
  setUpBackup: EXTENSION,
  syncBackupNow: EXTENSION,
  stopBackupSync: EXTENSION,
  deleteBackup: EXTENSION,
  findBackup: EXTENSION,
  restoreBackup: EXTENSION,
  resetAllWallets: EXTENSION,

  getState: EXTENSION,
  getBalance: EXTENSION,
  getArFee: EXTENSION,
  getArTotalSupply: EXTENSION,
  getTokenBalances: EXTENSION,
  getPendingTransfers: EXTENSION,
  getCollectibles: EXTENSION,
  getReferences: EXTENSION,
  getWatchedTokens: EXTENSION,
  previewWatchedToken: EXTENSION,
  reviewTokenDecimals: EXTENSION,
  addWatchedToken: EXTENSION,
  removeWatchedToken: EXTENSION,
  getActivity: EXTENSION,
  getPortfolioHistory: EXTENSION,
  getTokenPrices: EXTENSION,
  getTokenPriceHistory: EXTENSION,
  getConnectedApps: EXTENSION,
  listContacts: EXTENSION,
  listBrowserSites: EXTENSION,

  estimateTransfer: EXTENSION,
  assessRecipient: EXTENSION,
  submitTransfer: EXTENSION,
  estimateCollectibleSend: EXTENSION,
  sendCollectible: EXTENSION,
  estimateNameTarget: EXTENSION,
  setNameTarget: EXTENSION,

  getApproval: EXTENSION,
  getApprovalData: EXTENSION,
  resolveApproval: EXTENSION,
  submitDeviceSignature: EXTENSION,
  checkScanAttestation: EXTENSION,
  deviceActivity: EXTENSION,

  getNetworkSettings: EXTENSION,
  setNetworkSettings: EXTENSION,
  getLockSettings: EXTENSION,
  setLockSettings: EXTENSION,
  getAirgapMode: EXTENSION,
  setAirgapMode: EXTENSION,
  prepareAirgapRequest: EXTENSION,
  signAirgapRequest: EXTENSION,
  discardAirgapRequest: EXTENSION,
  getThemePreference: EXTENSION,
  setThemePreference: EXTENSION,
  getDisplaySettings: EXTENSION,
  setDisplaySettings: EXTENSION,
  getPriceTicker: EXTENSION,
  setPriceTicker: EXTENSION,
  getSecurityPhrase: EXTENSION,
  setSecurityPhrase: EXTENSION,
  revokeGrant: EXTENSION,
  getActiveSite: EXTENSION,
  useGleamOnSite: EXTENSION,
  stopGleamOnSite: EXTENSION,
  dismissSiteSuggestion: EXTENSION,
  saveContact: EXTENSION,
  deleteContact: EXTENSION,
  saveBrowserSite: EXTENSION,
  removeBrowserSite: EXTENSION,
  recordRecentSite: EXTENSION,
  clearRecentSites: EXTENSION,

  joinPoints: EXTENSION,
  leavePoints: EXTENSION,
  getPointsMemberships: EXTENSION,
  getPointsScores: EXTENSION,
  getPointsInviteUnlock: EXTENSION,
  redeemPointsInvite: EXTENSION,
  getPointsPendingInvite: EXTENSION,
  getPointsRevealSeen: EXTENSION,
  markPointsRevealSeen: EXTENSION,
  getPointsClaimPending: EXTENSION,
  setPointsClaimPending: EXTENSION,
  getPointsShareSeen: EXTENSION,
  markPointsShareSeen: EXTENSION,
  getPointsSeatsSeen: EXTENSION,
  markPointsSeatsSeen: EXTENSION,
  getAnnouncements: EXTENSION,
  getAppList: EXTENSION,
  getAvailableUpdate: EXTENSION,
  getScanStats: EXTENSION,
  getDismissedAnnouncements: EXTENSION,
  dismissAnnouncement: EXTENSION,
  getReviewPrompt: EXTENSION,
  finishReviewPrompt: EXTENSION,
  getTermsAccepted: EXTENSION,
  acceptTerms: EXTENSION,

  // Takes nothing; whatever is sent is ignored.
  getSiteWalletMode: { tier: "contentScript", params: z.unknown() },
  reportOtherWallet: {
    tier: "contentScript",
    params: z.object({
      walletName: z.string({ error: "reportOtherWallet needs a walletName." }),
      used: z.boolean({ error: "reportOtherWallet needs a boolean used." }),
      permissions: z.unknown().optional(),
    }),
  },
  providerCall: {
    tier: "contentScript",
    params: z.object({
      method: z.string({ error: "A provider call needs a method name." }),
      // Messaging is JSON, so `params: undefined` arrives as a missing key.
      params: z.unknown().optional(),
    }),
  },
} as const satisfies Record<BackgroundMessage, ExtensionMethodSpec | ContentScriptMethodSpec>;

export interface SiteMessageSpec<S extends z.ZodType = z.ZodType> {
  tier: "site";
  params: S;
  /** The reply to a message of this type that fails its origin or schema check. */
  refused: unknown;
}

/**
 * Messages the Gleam site's pages send with
 * `chrome.runtime.sendMessage(EXTENSION_ID, …)`, keyed by their `type`.
 * Chrome delivers these only from the manifest's `externally_connectable`
 * origin, and `dispatchSiteMessage` also checks Chrome's `sender.origin`
 * before parsing. A content script's messages arrive on `onMessage`
 * instead, so no dApp page can send one here. The schemas are strict
 * because a site page under XSS could send anything.
 */
export const SITE_MESSAGES = {
  "gleam-points:invite": {
    tier: "site",
    params: z.strictObject({
      type: z.literal("gleam-points:invite"),
      code: z.string().refine(isValidInviteCode),
    }),
    refused: { ok: false },
  },
  [SITE_ATTEST_MESSAGE_TYPE]: {
    tier: "site",
    params: z.strictObject({ type: z.literal(SITE_ATTEST_MESSAGE_TYPE), attestation: z.unknown() }),
    refused: attestFailure("refused", ""),
  },
  [SITE_ATTEST_STATUS_MESSAGE_TYPE]: {
    tier: "site",
    params: z.strictObject({ type: z.literal(SITE_ATTEST_STATUS_MESSAGE_TYPE) }),
    refused: { ok: false },
  },
} as const satisfies Record<string, SiteMessageSpec>;

export type SiteMessageType = keyof typeof SITE_MESSAGES;

export type SiteMessage<T extends SiteMessageType> = z.output<(typeof SITE_MESSAGES)[T]["params"]>;

// Only a plain object qualifies. A schema would read inherited fields as if
// they were the message's own.
export function readSiteMessage<T extends SiteMessageType>(type: T, message: unknown): SiteMessage<T> | null {
  if (typeof message !== "object" || message === null) return null;
  const prototype = Object.getPrototypeOf(message);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const parsed = SITE_MESSAGES[type].params.safeParse(message);
  return parsed.success ? (parsed.data as SiteMessage<T>) : null;
}

export function parseParams<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new Error(result.error.issues[0]?.message ?? "Invalid parameters.");
  }
  return result.data;
}
