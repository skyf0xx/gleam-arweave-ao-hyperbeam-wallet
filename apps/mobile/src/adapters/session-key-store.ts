import type { SessionKeyStorePort } from "@gleam/core";
import { Keyring } from "@gleam/core/signer";

/**
 * Keys live only in the worker's memory, never on disk. If the OS kills the app,
 * every wallet locks. The UI thread has no path to them. The worker answers only `dispatch`.
 */
export function createWorkerSessionKeys(): SessionKeyStorePort {
  return new Keyring();
}
