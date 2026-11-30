import { isRecord } from "./guards";

/**
 * Airgap mode: the phone works as an offline signer. The setting stays on
 * the device and out of the vault backup. Keeping the phone offline is the
 * user's job; the mode turns off the wallet's own network features.
 */
export interface AirgapMode {
  enabled: boolean;
}

/** Turning the mode off takes the vault password, as an unlock does. */
export type AirgapModeChange = { enabled: true } | { enabled: false; password: string };

export function isAirgapMode(value: unknown): value is AirgapMode {
  return isRecord(value) && typeof value.enabled === "boolean";
}
