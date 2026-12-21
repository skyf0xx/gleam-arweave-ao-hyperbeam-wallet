/**
 * The plain-text payloads Gleam Points signs (see POINTS.md § Identity).
 * The extension builds them and the points API parses them. Both sides
 * share one definition of each format here.
 *
 * Every payload starts with a fixed prefix and a kind. A signature over
 * one kind can never pass as another. The extension also refuses any
 * dApp signing request whose data starts with that prefix, so a site
 * can't get one of these signed on its own.
 */

import { ATTESTATION_ID_PATTERN, RELEASE_PATTERN } from "../scan/format";
import { userErrorMessage } from "../models/user-errors";
import { isArweaveId } from "../models/arweave-id";

export const POINTS_MESSAGE_PREFIX = "gleam-points:";

const POINTS_MESSAGE_PREFIX_BYTES = new TextEncoder().encode(POINTS_MESSAGE_PREFIX);

/**
 * True when the data starts with the points message prefix. Compared
 * as raw bytes, not as text: a dApp's data isn't always valid UTF-8,
 * and the signature covers the bytes, not a decoded string.
 */
export function isPointsMessage(data: Uint8Array): boolean {
  if (data.byteLength < POINTS_MESSAGE_PREFIX_BYTES.byteLength) return false;
  return POINTS_MESSAGE_PREFIX_BYTES.every((byte, index) => data[index] === byte);
}

/** How old a signed payload may be before the server rejects it. */
export const POINTS_MESSAGE_MAX_AGE_SECONDS = 600;

/** Clock skew allowed for a timestamp slightly in the future. */
const MAX_FUTURE_SKEW_SECONDS = 60;

const INVITE_CODE_PATTERN = /^[A-Z0-9]{6,16}$/;
const UNIX_SECONDS_PATTERN = /^\d{1,12}$/;

export function isValidInviteCode(code: string): boolean {
  return INVITE_CODE_PATTERN.test(code);
}

export function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase();
}

export interface RegisterMessage {
  deviceKeyThumbprint: string;
  inviteCode: string | null;
  issuedAt: number;
}

export function buildRegisterMessage(message: RegisterMessage): string {
  if (!isArweaveId(message.deviceKeyThumbprint)) {
    throw new Error("Device key thumbprint must be a 43-character base64url SHA-256 digest.");
  }
  if (message.inviteCode !== null && !isValidInviteCode(message.inviteCode)) {
    throw new Error(userErrorMessage("inviteCodeRejected", { code: message.inviteCode }));
  }
  assertUnixSeconds(message.issuedAt);
  return [
    "gleam-points",
    "register",
    "v1",
    message.deviceKeyThumbprint,
    message.inviteCode ?? "-",
    String(message.issuedAt),
  ].join(":");
}

export function parseRegisterMessage(text: string): RegisterMessage | null {
  const parts = text.split(":");
  if (parts.length !== 6) return null;
  const [scheme, kind, version, thumbprint, inviteCode, issuedAt] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  if (scheme !== "gleam-points" || kind !== "register" || version !== "v1") return null;
  if (!isArweaveId(thumbprint)) return null;
  if (inviteCode !== "-" && !isValidInviteCode(inviteCode)) return null;
  if (!UNIX_SECONDS_PATTERN.test(issuedAt)) return null;
  return {
    deviceKeyThumbprint: thumbprint,
    inviteCode: inviteCode === "-" ? null : inviteCode,
    issuedAt: Number(issuedAt),
  };
}

export function buildLeaveMessage(address: string, issuedAt: number): string {
  if (!isArweaveId(address)) throw new Error(`"${address}" isn't an Arweave address.`);
  assertUnixSeconds(issuedAt);
  return `gleam-points:leave:v1:${address}:${issuedAt}`;
}

export function parseLeaveMessage(text: string): { address: string; issuedAt: number } | null {
  const parts = text.split(":");
  if (parts.length !== 5) return null;
  const [scheme, kind, version, address, issuedAt] = parts as [string, string, string, string, string];
  if (scheme !== "gleam-points" || kind !== "leave" || version !== "v1") return null;
  if (!isArweaveId(address) || !UNIX_SECONDS_PATTERN.test(issuedAt)) return null;
  return { address, issuedAt: Number(issuedAt) };
}

export function buildRedeemMessage(code: string, issuedAt: number): string {
  if (!isValidInviteCode(code)) throw new Error(userErrorMessage("inviteCodeRejected", { code }));
  assertUnixSeconds(issuedAt);
  return `gleam-points:redeem:v1:${code}:${issuedAt}`;
}

export function parseRedeemMessage(text: string): { code: string; issuedAt: number } | null {
  const parts = text.split(":");
  if (parts.length !== 5) return null;
  const [scheme, kind, version, code, issuedAt] = parts as [string, string, string, string, string];
  if (scheme !== "gleam-points" || kind !== "redeem" || version !== "v1") return null;
  if (!isValidInviteCode(code) || !UNIX_SECONDS_PATTERN.test(issuedAt)) return null;
  return { code, issuedAt: Number(issuedAt) };
}

/**
 * Carries no timestamp. The attestation id already commits to the
 * whole attestation, and the server accepts only one per wallet per release.
 */
export function buildAttestMessage(release: string, attestationId: string): string {
  if (!RELEASE_PATTERN.test(release)) throw new Error(`"${release}" isn't an x.y.z release.`);
  if (!ATTESTATION_ID_PATTERN.test(attestationId)) {
    throw new Error("The attestation id must be a 64-character lowercase hex SHA-256 digest.");
  }
  return `gleam-points:attest:v1:${release}:${attestationId}`;
}

export function parseAttestMessage(text: string): { release: string; attestationId: string } | null {
  const parts = text.split(":");
  if (parts.length !== 5) return null;
  const [scheme, kind, version, release, attestationId] = parts as [string, string, string, string, string];
  if (scheme !== "gleam-points" || kind !== "attest" || version !== "v1") return null;
  if (!RELEASE_PATTERN.test(release) || !ATTESTATION_ID_PATTERN.test(attestationId)) return null;
  return { release, attestationId };
}

export type DeviceMessageKind = "heartbeat" | "me";

export function buildDeviceMessage(kind: DeviceMessageKind, issuedAt: number): string {
  assertUnixSeconds(issuedAt);
  return `gleam-points:${kind}:v1:${issuedAt}`;
}

export function parseDeviceMessage(kind: DeviceMessageKind, text: string): number | null {
  const parts = text.split(":");
  if (parts.length !== 4) return null;
  const [scheme, parsedKind, version, issuedAt] = parts as [string, string, string, string];
  if (scheme !== "gleam-points" || parsedKind !== kind || version !== "v1") return null;
  if (!UNIX_SECONDS_PATTERN.test(issuedAt)) return null;
  return Number(issuedAt);
}

export function isFreshIssuedAt(issuedAt: number, nowSeconds: number): boolean {
  return (
    issuedAt <= nowSeconds + MAX_FUTURE_SKEW_SECONDS &&
    nowSeconds - issuedAt <= POINTS_MESSAGE_MAX_AGE_SECONDS
  );
}

function assertUnixSeconds(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0 || !UNIX_SECONDS_PATTERN.test(String(value))) {
    throw new Error(`issuedAt must be a non-negative whole number of Unix seconds, got ${value}.`);
  }
}
