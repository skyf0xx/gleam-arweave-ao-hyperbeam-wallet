import { base64UrlToBytes, bytesToBase64Url } from "@gleam/core";
import { t } from "../i18n";

/**
 * WebAuthn ceremonies for passkey unlock. They run on extension pages,
 * since `navigator.credentials` doesn't exist in the service worker. The
 * relying party is this extension's own id, so a passkey made here only
 * ever works for this install of Gleam.
 *
 * Unlock relies on the PRF extension. The authenticator turns a stored
 * salt into a 32-byte secret only it can compute, after checking the
 * user. Gleam never checks the assertion signature. Nothing is unlocked
 * by it; only the PRF output can open the wrapped password.
 */

export type PasskeyErrorReason = "cancelled" | "unsupported" | "failed";

export class PasskeyError extends Error {
  constructor(
    readonly reason: PasskeyErrorReason,
    message: string,
  ) {
    super(message);
    this.name = "PasskeyError";
  }
}

const CEREMONY_TIMEOUT_MS = 120_000;

export function passkeysAvailable(): boolean {
  return typeof PublicKeyCredential !== "undefined" && typeof navigator.credentials?.create === "function";
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

function toPasskeyError(error: unknown): PasskeyError {
  if (error instanceof PasskeyError) return error;
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "AbortError") {
    return new PasskeyError("cancelled", t("app.passkeyCancelled"));
  }
  if (name === "NotSupportedError" || name === "SecurityError") {
    return new PasskeyError("unsupported", t("app.passkeyNotAvailable"));
  }
  return new PasskeyError("failed", t("app.passkeyFailed"));
}

function prfFirst(credential: PublicKeyCredential): Uint8Array<ArrayBuffer> | null {
  const first = credential.getClientExtensionResults().prf?.results?.first;
  if (!first) return null;
  return new Uint8Array(ArrayBuffer.isView(first) ? first.buffer.slice(first.byteOffset, first.byteOffset + first.byteLength) : first);
}

/**
 * One prompt offering every candidate. With more than one, the
 * authenticator evaluates the salt of whichever passkey the user picks.
 * With just one, it uses the plain, single-salt form instead.
 */
async function evaluatePrf(
  candidates: readonly { credentialId: string; prfSalt: string }[],
): Promise<{ credentialId: string; output: Uint8Array<ArrayBuffer> }> {
  let credential: Credential | null;
  try {
    credential = await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: candidates.map(({ credentialId }) => ({ type: "public-key", id: base64UrlToBytes(credentialId) })),
        userVerification: "required",
        timeout: CEREMONY_TIMEOUT_MS,
        extensions: {
          prf:
            candidates.length === 1
              ? { eval: { first: base64UrlToBytes(candidates[0]!.prfSalt) } }
              : { evalByCredential: Object.fromEntries(candidates.map(({ credentialId, prfSalt }) => [credentialId, { first: base64UrlToBytes(prfSalt) }])) },
        },
      },
    });
  } catch (error) {
    throw toPasskeyError(error);
  }
  if (!(credential instanceof PublicKeyCredential)) {
    throw new PasskeyError("cancelled", t("app.passkeyCancelled"));
  }
  const output = prfFirst(credential);
  if (!output) throw new PasskeyError("unsupported", t("app.passkeyUnsupported"));
  return { credentialId: bytesToBase64Url(new Uint8Array(credential.rawId)), output };
}

export interface CreatedPasskey {
  credentialId: string;
  prfSalt: string;
  prfOutput: string;
}

/**
 * Creates a passkey and reads its PRF output. Some authenticators
 * return the output right at creation. The rest need a second,
 * immediate assertion, which shows the user one more prompt.
 */
export async function createUnlockPasskey(): Promise<CreatedPasskey> {
  const salt = randomBytes(32);
  let credential: Credential | null;
  try {
    credential = await navigator.credentials.create({
      publicKey: {
        rp: { name: "Gleam" },
        user: { id: randomBytes(16), name: "Gleam wallet", displayName: "Gleam wallet" },
        challenge: randomBytes(32),
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        timeout: CEREMONY_TIMEOUT_MS,
        extensions: { prf: { eval: { first: salt } } },
      },
    });
  } catch (error) {
    throw toPasskeyError(error);
  }
  if (!(credential instanceof PublicKeyCredential)) {
    throw new PasskeyError("cancelled", t("app.passkeyCancelled"));
  }

  const credentialId = bytesToBase64Url(new Uint8Array(credential.rawId));
  const prfSalt = bytesToBase64Url(salt);
  const prf = credential.getClientExtensionResults().prf;
  if (prf?.enabled === false || prf === undefined) {
    forgetPasskey(credentialId);
    throw new PasskeyError("unsupported", t("app.passkeyUnsupported"));
  }

  let output = prfFirst(credential);
  if (!output) {
    try {
      output = (await evaluatePrf([{ credentialId, prfSalt }])).output;
    } catch (error) {
      forgetPasskey(credentialId);
      throw error;
    }
  }
  return { credentialId, prfSalt, prfOutput: bytesToBase64Url(output) };
}

export async function readPasskeyPrf(status: { credentialId: string; prfSalt: string }): Promise<string> {
  return bytesToBase64Url((await evaluatePrf([status])).output);
}

export async function readAnyPasskeyPrf(
  candidates: readonly { credentialId: string; prfSalt: string }[],
): Promise<{ credentialId: string; prfOutput: string }> {
  const { credentialId, output } = await evaluatePrf(candidates);
  return { credentialId, prfOutput: bytesToBase64Url(output) };
}

/**
 * Asks the password manager to delete a passkey Gleam no longer uses,
 * so it doesn't linger in the user's list. This is best effort. Not
 * every browser supports the signal, and nothing depends on it.
 */
export function forgetPasskey(credentialId: string): void {
  if (typeof PublicKeyCredential === "undefined") return;
  const signal = (
    PublicKeyCredential as unknown as {
      signalUnknownCredential?: (options: { rpId: string; credentialId: string }) => Promise<void>;
    }
  ).signalUnknownCredential;
  if (typeof signal !== "function") return;
  void signal.call(PublicKeyCredential, { rpId: location.hostname, credentialId }).catch(() => undefined);
}
