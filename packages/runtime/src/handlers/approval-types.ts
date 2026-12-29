import {
  type CollectibleRef,
  type ApprovalKind,
  type ConnectAppInfo,
  type ContentDigest,
  type DataItemInput,
  type EncryptAlgorithm,
  type NameTargetPreview,
  type NameTargetRequest,
  type PermissionType,
  type UnsignedPayload,
} from "@gleam/core";
import { type Attestation, type ParsedAttestation } from "@gleam/core/src/scan/attestation.ts";
import type { SiteAttestResponse } from "@gleam/messaging/src/site-protocol.ts";
import type { AttestationCheck } from "@gleam/messaging/src/protocol.ts";
import type { OwnershipProof } from "./points";
import type { SubmitTransferRequest } from "./transfer";

export interface SigningRequestInput {
  kind: Exclude<ApprovalKind, "connect" | "addToken">;
  recipient?: string | null;
  amount?: string | null;
  fee?: string | null;
  /** `null` for the native AR token, an AO processId otherwise. Set only for `transferAoTokens`. */
  token?: string | null;
  tokenDenomination?: number | null;
  tokenTicker?: string | null;
  collectible?: CollectibleRef | null;
  /** A `setNameTarget`'s name and new target; `fee` is then the reward plus the 1 winston the set carries. */
  nameTarget?: NameTargetPreview | null;
  unreadableTokenTransfer?: boolean;
  unreadableNameTarget?: boolean;
  tokenImpersonating?: boolean;
  payload: Uint8Array;
  /** A `sign` transaction's `data_root` and size, when its data was too large to send; `payload` is then empty. */
  digest?: ContentDigest;
  tags?: Array<{ name: string; value: string }>;
  firstSeenOrHighRisk?: boolean;
  /** Resolved by the dispatcher via `ReadsHandler.getNetworkSettings()`; `ApprovalHandler` has no settings access of its own. */
  gatewayUrl?: string;
  bundlerUrl?: string;
  target?: string;
  quantity?: string;
  reward?: string;
  last_tx?: string;
  /** `signDataItem`/`batchSignDataItem`'s items. `payload` and `tags` above are the first item's, for the preview. */
  dataItems?: DataItemInput[];
  /** Display-only AO-transfer metadata per `dataItems` entry, by index; never signed. */
  itemTokenMetadata?: Array<{
    tokenDenomination: number | null;
    tokenTicker: string | null;
    collectible?: boolean;
    impersonating?: boolean;
  } | null>;
  encryptAlgorithm?: EncryptAlgorithm;
  hashAlgorithm?: "SHA-256" | "SHA-384" | "SHA-512";
  /** `scanAttestation`'s attestation; `payload` is then the attest message it signs. */
  attestation?: Attestation;
  address?: string;
}

export interface AoTransferSigningInput {
  token: string;
  recipient: string;
  amount: string;
}

export interface AoTransferSubmitter {
  submitTransfer(req: SubmitTransferRequest): Promise<{ txId: string }>;
}

export interface DeviceTransferSubmitter {
  prepareDeviceTransfer(req: SubmitTransferRequest, ownerB64Url: string): Promise<UnsignedPayload>;
  finishDeviceTransfer(
    req: SubmitTransferRequest,
    unsigned: UnsignedPayload,
    signature: Uint8Array,
    expectedOwner: string,
  ): Promise<{ txId: string }>;
}

export interface DeviceNameTargetSubmitter {
  prepareDeviceNameTarget(req: NameTargetRequest, ownerB64Url: string): Promise<UnsignedPayload>;
  finishDeviceNameTarget(
    req: NameTargetRequest,
    unsigned: UnsignedPayload,
    signature: Uint8Array,
    expectedOwner: string,
  ): Promise<{ txId: string }>;
}

export type TransferSubmitter = AoTransferSubmitter & Partial<DeviceTransferSubmitter> & Partial<DeviceNameTargetSubmitter>;

// A keyfile signs and submits in one call. A hardware wallet signs in this
// window, then hands its proof over.
export interface ScanAttestationSubmitter {
  attest(req: { walletId: string; attestation: ParsedAttestation }): Promise<SiteAttestResponse>;
  submitAttestation(attestation: ParsedAttestation, proof: OwnershipProof): Promise<SiteAttestResponse>;
  check(attestation: ParsedAttestation, address?: string): Promise<AttestationCheck>;
}

// Thrown for a request the user rejected, closed or let time out, as opposed to one
// that was approved and then failed.
export class ApprovalDeclinedError extends Error {
  constructor(
    message: string,
    readonly timedOut: boolean,
  ) {
    super(message);
    this.name = "ApprovalDeclinedError";
  }
}

export interface PointsDeviceProof {
  owner: string;
  address: string;
  signature: string;
}

export interface WalletTransferRequest extends SubmitTransferRequest {
  tokenDenomination?: number | null;
  tokenTicker?: string | null;
  tokenImpersonating?: boolean;
}

export interface TokenWatchList {
  addWatchedToken(req: { address: string; processId: string }): Promise<unknown>;
}

export interface AddTokenRequestInput {
  kind: "addToken";
  address: string;
  processId: string;
  ticker: string | null;
  name: string | null;
  lookalike?: true;
}

export interface ConnectRequestInput {
  kind: "connect";
  requestedPermissions: PermissionType[];
  appInfo?: ConnectAppInfo | null;
  /** The requesting tab's favicon, kept on the grant when `appInfo` has no logo. */
  favIconUrl?: string | null;
}

// A `connect` may arrive before any wallet exists: the approval window runs
// onboarding first, and the grant goes to whichever wallet is active when the
// user approves.
export type CreateApprovalInput =
  | ({ origin: string; walletId: string | null } & ConnectRequestInput)
  | ({ origin: string; walletId: string } & SigningRequestInput)
  | ({ origin: string; walletId: string } & AddTokenRequestInput);

export type WalletApprovalInput = CreateApprovalInput extends infer U
  ? U extends unknown
    ? Omit<U, "origin" | "payload" | "tags"> & { payload?: Uint8Array }
    : never
  : never;
