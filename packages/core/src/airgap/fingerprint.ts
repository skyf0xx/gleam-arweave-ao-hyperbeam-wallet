import { sha256 } from "../models/bytes";
import type { HardwareDevice, WalletMethod } from "../models/wallet";
import { base64UrlToBytes } from "../vault/base64";

/**
 * The fingerprint a phone in Airgap mode pairs with. It stands in for the
 * BIP-32 master fingerprint Keystone's sign requests expect, which an RSA
 * keyfile doesn't have. It only routes a request to the right account.
 * It doesn't authenticate anything: that's the signed item's owner field
 * and the browser's own signature check.
 */
export async function airgapFingerprint(publicKeyB64Url: string): Promise<string> {
  const digest = await sha256(base64UrlToBytes(publicKeyB64Url));
  return Array.from(digest.slice(0, 4), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * A phone in Airgap mode and a real Keystone device pair and sign over
 * the same QR protocol and get stored the same way. The only way to
 * tell them apart is to recompute the phone's expected fingerprint and
 * compare it. A real Keystone's fingerprint is unrelated to its RSA key,
 * so this can mistake one for the other about once in four billion
 * times. The device picks its own fingerprint, so this only chooses a
 * label. It decides nothing about signing.
 */
export async function isAirgapWallet(wallet: {
  method: WalletMethod;
  device?: HardwareDevice;
  publicKey: string;
}): Promise<boolean> {
  if (wallet.method !== "keystone" || wallet.device?.kind !== "keystone") return false;
  try {
    return (await airgapFingerprint(wallet.publicKey)) === wallet.device.xfp.toLowerCase();
  } catch {
    return false;
  }
}
