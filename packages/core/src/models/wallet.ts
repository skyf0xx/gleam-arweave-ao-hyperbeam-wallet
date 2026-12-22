import { isRecord } from "./guards";
import { isArweaveId } from "./arweave-id";

export type { JWKInterface } from "arweave/web/lib/wallet";

/**
 * A stored key record. `jwk` wallets hold an encrypted keyfile.
 * `keystone`/`ledger` are hardware wallets: Gleam stores only the public
 * key and signing happens on the device. `watch` is only an address the
 * user follows, with no key anywhere, so it can't sign at all. `ethereum`
 * is modeled but not produced yet.
 */
export type WalletMethod = "jwk" | "ethereum" | "ledger" | "keystone" | "watch";

export type HardwareWalletMethod = "keystone" | "ledger";

/** Which key the Permaweb Ledger app derives: it picks one on the device, and each gives a different address. */
export type LedgerMode = "standard" | "legacy";

/**
 * What Gleam remembers about the device behind a hardware wallet. `xfp`
 * is the Keystone master fingerprint (8 hex characters), which a later
 * sign request must carry so the device can match it to its seed.
 */
export type HardwareDevice =
  | { kind: "keystone"; xfp: string }
  | {
      kind: "ledger";
      model?: string;
      appVersion?: string;
      /** Which Arweave app was open when connected. Informational only. */
      app?: "Arweave" | "Permaweb";
      /** The mode the device was in when connected; absent on apps older than 1.1.5. */
      mode?: LedgerMode;
    };

export function isHardwareWalletMethod(method: WalletMethod): method is HardwareWalletMethod {
  return method === "keystone" || method === "ledger";
}

export function isWatchWalletMethod(method: WalletMethod): boolean {
  return method === "watch";
}

/** Hardware and watch wallets: Gleam holds no key for them, so there is nothing to unlock. */
export function isKeylessWalletMethod(method: WalletMethod): boolean {
  return isHardwareWalletMethod(method) || isWatchWalletMethod(method);
}

/**
 * Whether Gleam has a password to lock behind. Only keyfile wallets are
 * encrypted under one; a vault of hardware and watch wallets has nothing
 * to lock.
 */
export function vaultHasPassword(wallets: readonly { method: WalletMethod }[]): boolean {
  return wallets.some((wallet) => !isKeylessWalletMethod(wallet.method));
}

/**
 * How a phrase import derived the key: the scheme and the wallet number
 * under the phrase. Never the phrase itself. Wallets from a keyfile,
 * a new random key or a device have none.
 */
export type WalletSourceScheme = "classic" | "standard-seeds";

export interface WalletSource {
  scheme: WalletSourceScheme;
  account: number;
  /**
   * Standard Seeds only: the address of wallet number 0 under the same
   * phrase, which ties a phrase's wallets together. It is an address, so
   * it is already public, and testing a guessed phrase against it costs a
   * full key derivation, like testing against any address. Records from
   * before this field have none; see `standardSeedOf`.
   */
  seed?: string;
}

export function isValidWalletSource(value: unknown): value is WalletSource {
  if (!isRecord(value)) return false;
  if (!Number.isInteger(value.account)) return false;
  const account = value.account as number;
  // The classic scheme has no wallet numbers: one phrase, one key.
  if (value.scheme === "classic") return account === 0 && value.seed === undefined;
  return (
    value.scheme === "standard-seeds" &&
    account >= 0 &&
    account <= 0x7fffffff &&
    (value.seed === undefined || (typeof value.seed === "string" && isArweaveId(value.seed)))
  );
}

/**
 * The phrase a Standard Seeds wallet came from, as the address of that
 * phrase's wallet number 0. `undefined` for any other wallet. A wallet
 * number 0 stored without `seed` is its own.
 */
export function standardSeedOf(wallet: { address: string; source?: WalletSource }): string | undefined {
  const { source } = wallet;
  if (source?.scheme !== "standard-seeds") return undefined;
  return source.seed ?? (source.account === 0 ? wallet.address : undefined);
}

export interface Wallet {
  id: string;
  address: string;
  name: string;
  method: WalletMethod;
  publicKey: string;
  createdAt: number;
  updatedAt: number;
  /**
   * The encrypted Vault envelope wrapping this Wallet's key material.
   * `null` for hardware and watch wallets, which store no key material at all.
   */
  encryptedKeyfile: VaultEnvelope | null;
  /**
   * Set only once a keyfile download or clipboard copy actually succeeds,
   * not merely offered. `null` for a wallet never backed up, including
   * every record stored before this field existed.
   */
  backupConfirmedAt: number | null;
  /** Set only on a keyfile wallet imported from a recovery phrase. */
  source?: WalletSource;
  /** Set only on hardware wallets. */
  device?: HardwareDevice;
}

const KEYSTONE_XFP_PATTERN = /^[0-9a-fA-F]{8}$/;

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === "string";
}

export function isValidHardwareDevice(value: unknown): value is HardwareDevice {
  if (!isRecord(value)) return false;
  const candidate = value;
  if (candidate.kind === "keystone") {
    return typeof candidate.xfp === "string" && KEYSTONE_XFP_PATTERN.test(candidate.xfp);
  }
  if (candidate.kind === "ledger") {
    return (
      isOptionalString(candidate.model) &&
      isOptionalString(candidate.appVersion) &&
      (candidate.app === undefined || candidate.app === "Arweave" || candidate.app === "Permaweb") &&
      (candidate.mode === undefined || candidate.mode === "standard" || candidate.mode === "legacy")
    );
  }
  return false;
}

/**
 * Whether `value` is a wallet record as storage or a backup may hold it.
 * Both are untrusted input: a record is re-checked on every load, and a
 * malformed one is dropped rather than trusted.
 */
export function isValidWallet(value: unknown): value is Wallet {
  if (!isRecord(value)) return false;
  const candidate = value;
  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    typeof candidate.address === "string" &&
    candidate.address.length > 0 &&
    typeof candidate.name === "string" &&
    (candidate.method === "jwk" ||
      candidate.method === "ethereum" ||
      candidate.method === "ledger" ||
      candidate.method === "keystone" ||
      candidate.method === "watch") &&
    typeof candidate.publicKey === "string" &&
    typeof candidate.createdAt === "number" &&
    typeof candidate.updatedAt === "number" &&
    (candidate.encryptedKeyfile === null ||
      isRecord(candidate.encryptedKeyfile)) &&
    // Records stored before this field existed lack it; they read as never confirmed.
    (candidate.backupConfirmedAt === undefined ||
      candidate.backupConfirmedAt === null ||
      typeof candidate.backupConfirmedAt === "number") &&
    (isHardwareWalletMethod(candidate.method as Wallet["method"])
      ? candidate.encryptedKeyfile === null &&
        isValidHardwareDevice(candidate.device) &&
        candidate.device.kind === candidate.method
      : candidate.device === undefined) &&
    (candidate.method !== "watch" || candidate.encryptedKeyfile === null) &&
    (candidate.source === undefined || (candidate.method === "jwk" && isValidWalletSource(candidate.source)))
  );
}

/**
 * The subset of a Wallet safe to return across the messaging boundary
 * for lifecycle calls (create/import/switch) — never includes
 * `encryptedKeyfile`.
 */
export interface WalletSummary {
  id: string;
  address: string;
  name: string;
  method: WalletMethod;
  publicKey: string;
  createdAt: number;
  updatedAt: number;
  backupConfirmedAt: number | null;
  source?: WalletSource;
  device?: HardwareDevice;
}

/**
 * The encryption envelope wrapping a Wallet's key material: a password KDF
 * deriving a non-extractable AES-256-GCM key, random salt/IV, record-bound
 * AAD (`gleam:v<version>:<walletId>:<address>`).
 *
 * New envelopes are version 2 (Argon2id). Version 1 (PBKDF2) is only read,
 * and is re-encrypted as version 2 on the next unlock.
 */
export type VaultEnvelope = VaultEnvelopeV1 | VaultEnvelopeV2;

export interface VaultEnvelopeV1 {
  version: 1;
  algorithm: "AES-GCM";
  kdf: "PBKDF2-HMAC-SHA256";
  iterations: 600_000;
  /** Base64-encoded random salt used in key derivation. */
  salt: string;
  /** Base64-encoded random initialization vector. */
  iv: string;
  /** Base64-encoded ciphertext of the JWK keyfile. */
  ciphertext: string;
}

/** Stored per envelope so the cost can be raised later. */
export interface Argon2idParams {
  memoryKiB: number;
  /** Passes over memory. */
  iterations: number;
  parallelism: number;
}

export interface VaultEnvelopeV2 extends Argon2idParams {
  version: 2;
  algorithm: "AES-GCM";
  kdf: "Argon2id";
  /** Base64-encoded random salt used in key derivation. */
  salt: string;
  /** Base64-encoded random initialization vector. */
  iv: string;
  /** Base64-encoded ciphertext of the JWK keyfile. */
  ciphertext: string;
}
