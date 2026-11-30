import { sha256 } from "../models/bytes";
import { base64UrlToBytes } from "../vault/base64";

/**
 * The `xfp` a phone in Airgap mode pairs with: the first 4 bytes of
 * SHA-256 over the account's RSA modulus, as 8 lowercase hex characters.
 *
 * Keystone's sign requests name the account by its master fingerprint, a
 * BIP-32 value an RSA keyfile doesn't have. Hashing the public key gives
 * a value that is fixed for the key's life, that the browser could also
 * compute from the key it already holds, and that differs between
 * accounts on one phone, so the phone can tell which account a request is
 * for. It holds nothing secret. Four bytes route a request but don't
 * authenticate it: the owner inside a transaction or data item, and the
 * browser's own signature check, decide that.
 */
export async function airgapFingerprint(publicKeyB64Url: string): Promise<string> {
  const digest = await sha256(base64UrlToBytes(publicKeyB64Url));
  return Array.from(digest.slice(0, 4), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
