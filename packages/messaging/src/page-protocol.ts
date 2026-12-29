export const REQUEST = "GLEAM_API_CALL";
export const RESPONSE = "GLEAM_API_RESPONSE";
export const EVENT = "GLEAM_EVENT";
export const SITE_MODE = "GLEAM_SITE_MODE";
/** Sent only once another wallet is on the page. A page with Gleam alone never wakes the background just by loading. */
export const SITE_MODE_REQUEST = "GLEAM_SITE_MODE_REQUEST";
export const OTHER_WALLET = "GLEAM_OTHER_WALLET";

/** The mobile dApp view's page-to-native channel: JSON text through `webkit.messageHandlers[name].postMessage` on iOS and `window[name].postMessage` on Android. */
export const NATIVE_BRIDGE_HANDLER = "gleamDappView";
/** The window `CustomEvent` type the mobile dApp view delivers the wallet's envelopes with, as JSON text in `detail`. */
export const NATIVE_BRIDGE_EVENT = "gleamdappview";

/**
 * The ArConnect-compatible method surface injected as
 * `window.arweaveWallet`: core's `PROVIDER_METHODS` plus
 * `REFUSED_PROVIDER_METHODS`. The refused ones stay defined so a dApp
 * gets a clear error instead of a missing method. A page-originated
 * message can only ever reach this set, never the key or approval
 * methods.
 * See https://github.com/wanderwallet/wander-docs/tree/main/api for details
 */
export const PROVIDER_SURFACE_METHODS = [
  "connect",
  "disconnect",
  "getPermissions",
  "getActiveAddress",
  "getAllAddresses",
  "getActivePublicKey",
  "getWalletNames",
  "getArweaveConfig",
  "getBalances",
  "sign",
  "dispatch",
  "encrypt",
  "decrypt",
  "signature",
  "signMessage",
  "privateHash",
  "verifyMessage",
  "signDataItem",
  "batchSignDataItem",
  "transferAoTokens",
  "tokenBalance",
  "userTokens",
  "addToken",
  "isTokenAdded",
] as const;

export type ProviderSurfaceMethod = (typeof PROVIDER_SURFACE_METHODS)[number];

export const APPROVAL_TIMEOUT_MS = 5 * 60_000;

/**
 * How long a scan attestation waits for an answer. Longer than
 * `APPROVAL_TIMEOUT_MS` because the user reads a report of up to 20,000
 * characters, may join Gleam Points first, and a hardware join opens a
 * second window.
 */
export const SCAN_ATTESTATION_TIMEOUT_MS = 20 * 60_000;

/**
 * The longest an approval can stay open, counted from when it was
 * created. A hardware wallet's request waits past `APPROVAL_TIMEOUT_MS`
 * while the page reports device activity. A Ledger app can take minutes
 * to open the first time.
 */
export const APPROVAL_MAX_MS = 15 * 60_000;

/**
 * The page must wait at least as long as the background can
 * (`APPROVAL_MAX_MS`) for these. A shorter page timeout would report a
 * failure to the dApp while the approval is still open, signing or
 * posting through `dispatch`.
 */
export const APPROVAL_GATED_METHODS: readonly ProviderSurfaceMethod[] = [
  "connect",
  "sign",
  "dispatch",
  "encrypt",
  "decrypt",
  "signMessage",
  "signDataItem",
  "batchSignDataItem",
  "transferAoTokens",
  "addToken",
];

/**
 * A request whose data totals more than this may send digests in place
 * of the data, for items that name no recipient. The provider then sends
 * them on its own, and the wallet refuses a digest in a smaller request,
 * whose contents it can show.
 */
export const DIGEST_REQUEST_BYTES = 512 * 1024;

export interface TaggedArrayBuffer {
  __gleamType: "ArrayBuffer";
  data: number[];
}

export interface TaggedUint8Array {
  __gleamType: "Uint8Array";
  data: number[];
}

export type TaggedBinary = TaggedArrayBuffer | TaggedUint8Array;

export function isTaggedBinary(value: unknown): value is TaggedBinary {
  if (value === null || typeof value !== "object") return false;
  const candidate = value as Partial<TaggedBinary>;
  return (
    (candidate.__gleamType === "ArrayBuffer" || candidate.__gleamType === "Uint8Array") &&
    Array.isArray(candidate.data)
  );
}

// Avoids `instanceof`. WebCrypto results, page values and test globals
// can each come from a different realm.
export function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return Object.prototype.toString.call(value) === "[object ArrayBuffer]";
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function encodeTaggedBinary(value: unknown): unknown {
  return mapBinaryDeep(value, (bytes, kind) => ({ __gleamType: kind, data: Array.from(bytes) }) as TaggedBinary);
}

export function decodeTaggedBinary(value: unknown): unknown {
  if (isTaggedBinary(value)) {
    // Uint8Array.from would coerce each element. That throws a TypeError on an object with no usable toString.
    if (!value.data.every((byte) => typeof byte === "number")) throw new Error("Binary data must be an array of numbers.");
    const bytes = Uint8Array.from(value.data);
    return value.__gleamType === "ArrayBuffer" ? bytes.buffer : bytes;
  }
  if (Array.isArray(value)) {
    return value.map(decodeTaggedBinary);
  }
  if (isPlainRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, decodeTaggedBinary(entry)]));
  }
  return value;
}

/** `id` is a fresh random hex string per request, matched on the response. */
export interface PageRequestEnvelope {
  type: typeof REQUEST;
  id: string;
  method: ProviderSurfaceMethod;
  params: unknown;
}

export interface PageResponseEnvelope {
  type: typeof RESPONSE;
  id: string;
  result?: unknown;
  error?: { message: string };
}

/**
 * `walletSwitch` matches Wander's own naming for an active-account
 * change. `connect`/`disconnect` mirror the provider surface method
 * names, the convention ArConnect-compatible dApps already listen for.
 */
export const PROVIDER_EVENT = {
  CONNECT: "connect",
  DISCONNECT: "disconnect",
  WALLET_SWITCH: "walletSwitch",
} as const;

export type ProviderEventName = (typeof PROVIDER_EVENT)[keyof typeof PROVIDER_EVENT];

/** Mirrors ArConnect's post-connect notification. Fires once `connect()` resolves or an existing grant is reconfirmed. */
export interface ConnectEventPayload {
  activeAddress: string;
}

/** Matches ArConnect's own `disconnect` event shape (no payload). */
export type DisconnectEventPayload = Record<string, never>;

/** Matches Wander's own `walletSwitch` event shape (`{ address: string }`). */
export interface WalletSwitchEventPayload {
  address: string;
}

export type ProviderEventMap = {
  [PROVIDER_EVENT.CONNECT]: ConnectEventPayload;
  [PROVIDER_EVENT.DISCONNECT]: DisconnectEventPayload;
  [PROVIDER_EVENT.WALLET_SWITCH]: WalletSwitchEventPayload;
};

/**
 * `event`/`data` stay a generic `string`/`unknown` pairing because this
 * envelope crosses `postMessage`, which erases type parameters when it
 * serializes to JSON. `ProviderEventMap` holds `data`'s real shape for
 * each `event`.
 */
export interface PageEventEnvelope {
  type: typeof EVENT;
  event: string;
  data: unknown;
}

export interface PageSiteModeRequestEnvelope {
  type: typeof SITE_MODE_REQUEST;
}

export interface PageSiteModeEnvelope {
  type: typeof SITE_MODE;
  useGleam: boolean;
}

/**
 * Sent once when the provider first sees the other wallet (`used: false`)
 * and once when the page first calls it (`used: true`). A page can forge
 * this for itself to make Gleam's popup offer "Use Gleam here" on that
 * site. Taking the offer is still the user's choice, made in the popup,
 * and every signature still opens its own approval window.
 * `permissions` only preselects which permission switches start on.
 */
export interface PageOtherWalletEnvelope {
  type: typeof OTHER_WALLET;
  walletName: string;
  used: boolean;
  permissions?: string[];
}

export type PageMessageEnvelope =
  | PageRequestEnvelope
  | PageResponseEnvelope
  | PageEventEnvelope
  | PageSiteModeRequestEnvelope
  | PageSiteModeEnvelope
  | PageOtherWalletEnvelope;

export function createOtherWalletDedup() {
  let presence = false;
  let use = false;
  let permissions = "";
  return {
    /** A use also counts as a sighting. */
    firstReport(used: boolean): boolean {
      if (used ? use : presence) return false;
      presence = true;
      if (used) use = true;
      return true;
    },
    newPermissions(list: readonly string[]): boolean {
      const key = list.join(",");
      if (key === permissions) return false;
      permissions = key;
      return true;
    },
  };
}

/** Only the error's message goes to the page. */
export async function handlePageRequest(
  envelope: PageRequestEnvelope,
  call: (method: ProviderSurfaceMethod, params: unknown) => Promise<unknown>,
  reply: (response: PageResponseEnvelope) => void,
): Promise<void> {
  const response: PageResponseEnvelope = { type: RESPONSE, id: envelope.id };
  try {
    response.result = await call(envelope.method, envelope.params);
  } catch (error) {
    response.error = { message: error instanceof Error ? error.message : String(error) };
  }
  reply(response);
}

export function mapBinaryDeep(
  value: unknown,
  encodeLeaf: (bytes: Uint8Array, kind: "ArrayBuffer" | "Uint8Array") => unknown,
): unknown {
  if (isArrayBuffer(value)) return encodeLeaf(new Uint8Array(value), "ArrayBuffer");
  if (ArrayBuffer.isView(value)) return encodeLeaf(new Uint8Array(value.buffer, value.byteOffset, value.byteLength), "Uint8Array");
  if (Array.isArray(value)) return value.map((entry) => mapBinaryDeep(entry, encodeLeaf));
  if (isPlainRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, mapBinaryDeep(entry, encodeLeaf)]));
  }
  return value;
}
