import type { JWKInterface } from "../models/wallet";
import type { RsaPssSignParams } from "../vault/signer";

type Bytes = Uint8Array<ArrayBuffer>;

/**
 * Holds unlocked wallets' private keys, keyed by wallet id, and
 * performs private-key operations with them. Callers hand over a key
 * once, at unlock. After that they only get signatures and plaintexts
 * back. There's no way to read a key back out of this port.
 *
 * `Keyring` (`signer/keyring.ts`) is the in-memory implementation. The
 * extension runs it inside an offscreen document and reaches it through
 * `apps/extension/src/adapters/offscreen-keyring.ts`.
 */
export interface SessionKeyStorePort {
  importKey(walletId: string, jwk: JWKInterface): Promise<void>;
  /** Signs the given data exactly as is. Rejects for a wallet with no key. */
  sign(walletId: string, params: RsaPssSignParams, data: Bytes): Promise<Bytes>;
  /** Decrypts with RSA-OAEP/SHA-256. Rejects for a wallet with no key. */
  decrypt(walletId: string, ciphertext: Bytes, label?: Bytes): Promise<Bytes>;
  has(walletIds: readonly string[]): Promise<string[]>;
  remove(walletId: string): Promise<void>;
  /**
   * Holds the vault backup's key beside the wallets' keys, replacing
   * any earlier one. The caller wipes `raw` after this call.
   */
  importBackupKey(raw: Bytes): Promise<void>;
  sealBackup(plaintext: Bytes, backupId: string): Promise<Bytes>;
  /** Rejects with no backup key, or if the body doesn't match this key and backup. */
  openBackup(sealed: Bytes, backupId: string): Promise<Bytes>;
  removeBackupKey(): Promise<void>;
  clear(): Promise<void>;
}
