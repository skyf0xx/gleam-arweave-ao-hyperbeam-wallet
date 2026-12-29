import type { PermissionType } from "./permission";
import type { CollectibleRef } from "./collectible";
import type { HardwareDevice, HardwareWalletMethod } from "./wallet";
import type { AttestationAnswer, ScanResult } from "../scan/attestation";
import type { Tag } from "./tag";

export type ApprovalKind =
  | "connect"
  | "sign"
  | "dispatch"
  | "signDataItem"
  | "batchSignDataItem"
  | "encrypt"
  | "decrypt"
  | "transferAoTokens"
  | "signMessage"
  | "addToken"
  | "transfer"
  | "pointsProof"
  | "scanAttestation"
  | "setNameTarget";

/**
 * A dApp's self-reported identity, passed in by the dApp itself. It's
 * untrusted, so it's shown beside the origin, never in place of it. The
 * origin is what's authoritative. A `null` field falls back to the
 * origin-derived display the connection screen already uses.
 */
export interface ConnectAppInfo {
  name: string | null;
  logo: string | null;
}

export interface ConnectApprovalPreview {
  kind: "connect";
  requestedPermissions: PermissionType[];
  appInfo: ConnectAppInfo | null;
}

/**
 * A decoded preview of a signing request: recipient, amount, fee, a
 * decoded-data preview, tags, and a hash of the exact signing payload.
 * Fields are optional because not every signing kind carries every
 * field. `encrypt`, for example, has no recipient.
 *
 * `token` says which token the amount and fee are in: `null` for AR,
 * an AO process id otherwise. It only matters when `amount` is set.
 *
 * `tokenDenomination` is how many decimal places that token's amount
 * has, resolved the same way a token balance's denomination is. It's
 * `null` for AR, which always shows through its own AR formatting, and
 * also null if that resolution failed or hasn't run yet. The approval
 * screen then shows the raw atomic amount instead of guessing a scale.
 *
 * `tokenTicker` is that same lookup's ticker, shown as the unit label
 * once the amount is scaled. It's `null` for AR, or when the lookup
 * couldn't resolve a ticker, in which case the screen falls back to a
 * shortened process id.
 */
export interface SigningApprovalPreview {
  kind:
    | "sign"
    | "dispatch"
    | "signDataItem"
    | "batchSignDataItem"
    | "encrypt"
    | "decrypt"
    | "transferAoTokens"
    | "signMessage"
    | "transfer"
    | "pointsProof"
    | "setNameTarget";
  recipient: string | null;
  amount: string | null;
  fee: string | null;
  token: string | null;
  tokenDenomination: number | null;
  tokenTicker: string | null;
  /** Set for a wallet `transfer` that sends this collectible, or a `transferAoTokens` call that moves it. `amount` is then 0 AR for a wallet send, 1 for a token transfer. */
  collectible?: CollectibleRef | null;
  /** Set for a `setNameTarget`, or a site's transaction that is one: the name and the id it will point to. `fee` is then the reward plus the 1 winston the set carries. */
  nameTarget?: NameTargetPreview | null;
  /** Set when a transaction looks like a name change that can't be read cleanly. It shows as the plain transaction with a warning. */
  unreadableNameTarget?: boolean;
  /**
   * Set when a transaction looks like a token transfer that can't be
   * read cleanly. It then shows as the plain transaction with a
   * warning to check its tags.
   */
  unreadableTokenTransfer?: boolean;
  /** Set when `token`'s ticker or name copies a registered token's, but `token` isn't that token's process. */
  tokenImpersonating?: true;
  decodedData: string | null;
  /** The signed data's length in bytes, shown when `decodedData` can't show it as text. */
  dataSize?: number;
  /** Set when `decodedData` holds only the start of longer text. `getApprovalData` returns the rest. */
  dataTruncated?: true;
  /** Set when the data was too large to send to the wallet, which then signs the hash the site gave. `decodedData` and `payloadHash` are null. */
  dataTooLarge?: true;
  tags: Tag[];
  payloadHash: string | null;
  /**
   * Every item `signDataItem` or `batchSignDataItem` will sign, in
   * order. A batch approval isn't just the first item's data and tags.
   * `null` for every other kind.
   */
  items: Array<{
    decodedData: string | null;
    dataSize?: number;
    dataTruncated?: true;
    /** As the preview's own `dataTooLarge`. */
    dataTooLarge?: true;
    tags: Tag[];
    target: string | null;
    payloadHash: string | null;
    /** Set when the item is an AO `Transfer` message, read from its own target and tags. */
    transfer: DataItemTransferPreview | null;
    /**
     * Set when the item looks like an AO `Transfer` that can't be read
     * cleanly. It then shows as the plain item with a warning to check its tags.
     */
    unreadableTokenTransfer?: boolean;
  }> | null;
}

export interface NameTargetPreview {
  carrier: string;
  /** `null` when a site asks for a name that isn't in the wallet's own list. */
  label: string | null;
  target: string;
}

/**
 * An AO token transfer carried by a data item. `token`, `recipient` and
 * `amount` come from the signed item. `tokenDenomination` and
 * `tokenTicker` carry the same best-effort metadata a token-transfer
 * preview does, `null` when unresolved. `collectible` is set when the
 * item transfers one unit of that collectible. The preview then shows
 * the collectible instead of one raw unit of an unknown token.
 */
export interface DataItemTransferPreview {
  token: string;
  recipient: string;
  amount: string;
  tokenDenomination: number | null;
  tokenTicker: string | null;
  collectible?: CollectibleRef | null;
  /** See `SigningApprovalPreview.tokenImpersonating`. */
  tokenImpersonating?: true;
}

/**
 * A dApp asking to add an AO token to the active wallet's token list.
 * The background resolves its metadata before the window opens, so
 * the user sees what the process claims to be, not just its id. A
 * field the process didn't resolve is `null`.
 */
export interface AddTokenApprovalPreview {
  kind: "addToken";
  processId: string;
  ticker: string | null;
  name: string | null;
  /** The address whose token list the token joins. */
  address: string;
  lookalike?: true;
}

/**
 * The Gleam site asking the wallet to sign a community scan
 * attestation. Every text field came from an agent's output through a
 * link, so the window only ever shows it as plain text. Signing proves
 * the wallet vouches for the scan. It signs no transaction and moves nothing.
 */
export interface ScanAttestationApprovalPreview {
  kind: "scanAttestation";
  /** The wallet that signs, and so the one that gets the points. */
  walletId: string;
  address: string;
  /** Lowercase hex SHA-256 of the canonical attestation. */
  attestationId: string;
  /** `gleam-points:attest:v1:<release>:<attestationId>`, what is signed. */
  message: string;
  release: string;
  commit: string;
  model: string;
  challenge: string;
  result: ScanResult;
  answers: AttestationAnswer[];
  report: string;
}

export type ApprovalPreview =
  | ConnectApprovalPreview
  | SigningApprovalPreview
  | AddTokenApprovalPreview
  | ScanAttestationApprovalPreview;

/** Origin for a request Gleam makes for itself, such as a hardware-wallet send from the popup. It signs in the approval window like a dApp's request. */
export const WALLET_APPROVAL_ORIGIN = "gleam:wallet";

/**
 * One thing the device signs, as it crosses the messaging boundary. A
 * transaction is the unsigned format-2 JSON, with `signature` and `id`
 * left empty. A data item is the unsigned bytes, base64url-encoded. A
 * message is the raw `signMessage` data, also base64url-encoded.
 */
export type DeviceSigningPayload =
  | {
      kind: "transaction";
      transaction: {
        format: number;
        id: string;
        last_tx: string;
        owner: string;
        tags: Tag[];
        target: string;
        quantity: string;
        data: string;
        data_size: string;
        data_root: string;
        reward: string;
        signature: string;
      };
    }
  | { kind: "dataItem"; raw: string }
  | { kind: "message"; data: string };

/**
 * Decoded by the background straight from the device payload. The user
 * confirms the fee and amounts that actually get signed, not the
 * preview's earlier estimates. Amounts are atomic strings: Winston for
 * a transaction, the token's own unit for an AO transfer.
 */
export type DeviceSigningSummary =
  | {
      kind: "transaction";
      recipient: string | null;
      quantity: string;
      fee: string;
      dataSize: string;
      /** As `SigningApprovalPreview.unreadableTokenTransfer`. */
      unreadableTokenTransfer?: boolean;
    }
  /** `dataSize` counts the item's data bytes, which the signature also covers, beside the transfer's tags. */
  | { kind: "aoTransfer"; process: string; recipient: string; quantity: string; dataSize: number }
  /**
   * A zero-AR L1 transaction whose tags move `quantity` of an
   * L1-scheduled token. `fee` is the AR reward the transaction actually carries.
   */
  | { kind: "l1TokenTransfer"; process: string; recipient: string; quantity: string; fee: string }
  /** A zero-AR L1 transaction whose tags move one collectible. */
  | { kind: "collectibleTransfer"; asset: string; recipient: string; fee: string }
  /** A 1-winston L1 "set" on a name's carrier. `fee` is the reward plus that winston. */
  | { kind: "nameTarget"; carrier: string; target: string; fee: string }
  | {
      kind: "dataItem";
      target: string | null;
      dataSize: number;
      /** As the preview item's `unreadableTokenTransfer`. */
      unreadableTokenTransfer?: boolean;
    }
  /** `text` is the message as UTF-8, or null when it isn't valid text. */
  | { kind: "message"; text: string | null; size: number };

/** The page answers with one base64url signature per payload, in order. */
export interface DeviceSigningRequest {
  method: HardwareWalletMethod;
  device: HardwareDevice | null;
  address: string;
  /** The wallet's stored owner (base64url RSA modulus); every payload names it. */
  publicKey: string;
  payloads: DeviceSigningPayload[];
  /** One per payload, in the same order. */
  summaries: DeviceSigningSummary[];
  /** Time after which the request times out, unless the page reports device activity. */
  deadline: number;
}

export interface ApprovalRequest {
  requestId: string;
  kind: ApprovalKind;
  origin: string;
  createdAt: number;
  preview: ApprovalPreview;
  /** The site's icon from its grant, saved and checked when it connected. Absent for Gleam's own requests. */
  siteIcon?: string | null;
  /**
   * The wallet this request signs or sends from, fixed when the
   * request was made. Never the wallet that happens to be active when
   * the window opens. The approval shows it as "From". Absent for
   * requests that sign nothing, like connect or addToken, and when the
   * fixed wallet no longer exists.
   */
  signingWallet?: { id: string; address: string };
  /** Set once a hardware wallet's request is approved and waits for the device's signatures. */
  device?: DeviceSigningRequest;
}
