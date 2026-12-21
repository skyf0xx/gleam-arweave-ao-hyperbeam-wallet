import { base64UrlToBytes, bytesToBase64Url } from "../vault/base64";
import { isRecord } from "../models/guards";
import { isArweaveId } from "../models/arweave-id";
import { sha256 } from "../models/bytes";

export interface DevicePublicJwk {
  kty: "EC";
  crv: "P-256";
  x: string;
  y: string;
}

/**
 * The standard thumbprint of a device's public key: a SHA-256 hash over
 * its required fields, sorted alphabetically with no whitespace. The
 * register payload carries this instead of the whole key. The server
 * recomputes it from the key it receives.
 */
export async function deviceKeyThumbprint(jwk: DevicePublicJwk): Promise<string> {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return bytesToBase64Url(await sha256(new TextEncoder().encode(canonical)));
}

export { addressFromOwner } from "../keys/address";

export function isDevicePublicJwk(value: unknown): value is DevicePublicJwk {
  if (!isRecord(value)) return false;
  const candidate = value;
  return (
    candidate.kty === "EC" &&
    candidate.crv === "P-256" &&
    typeof candidate.x === "string" &&
    isArweaveId(candidate.x) &&
    typeof candidate.y === "string" &&
    isArweaveId(candidate.y)
  );
}

const DEVICE_SIGNATURE_PARAMS: EcdsaParams = { name: "ECDSA", hash: "SHA-256" };

export async function signDeviceMessage(privateKey: CryptoKey, message: string): Promise<string> {
  const signature = await crypto.subtle.sign(DEVICE_SIGNATURE_PARAMS, privateKey, new TextEncoder().encode(message));
  return bytesToBase64Url(new Uint8Array(signature));
}

export async function verifyDeviceSignature(
  publicJwk: DevicePublicJwk,
  message: string,
  signature: string,
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: publicJwk.kty, crv: publicJwk.crv, x: publicJwk.x, y: publicJwk.y },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      DEVICE_SIGNATURE_PARAMS,
      key,
      base64UrlToBytes(signature),
      new TextEncoder().encode(message),
    );
  } catch {
    // A malformed key or signature just fails verification. It isn't a server error.
    return false;
  }
}
