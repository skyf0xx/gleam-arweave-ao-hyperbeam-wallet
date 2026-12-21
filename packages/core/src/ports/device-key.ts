import type { DevicePublicJwk } from "../points/identity";

export interface DeviceKey {
  /** The standard thumbprint of the public key. Used as the server's device id. */
  id: string;
  publicKey: DevicePublicJwk;
  privateKey: CryptoKey;
}

/**
 * The install's Gleam Points device key. Implemented by
 * `runtime/src/device-key-store.ts` over IndexedDB.
 */
export interface DeviceKeyPort {
  /**
   * Returns the stored key, creating it on first use. Concurrent first
   * uses must resolve to the same key.
   */
  loadOrCreate(): Promise<DeviceKey>;
}
