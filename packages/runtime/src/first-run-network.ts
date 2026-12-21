import type { NetworkSettings, StoragePort } from "@gleam/core";
import { resolveInitialGatewayUrl } from "@gleam/core/src/arweave/first-run-gateway.ts";
import type { ReadsHandler } from "./handlers/reads";
import { NETWORK_SETTINGS_KEY } from "./storage-keys";
import { updateStored } from "./storage-update";

/** Only writes the network settings when they were empty. A gateway the user already chose is never touched. */
export async function initializeNetworkSettingsIfMissing(
  storage: StoragePort,
  reads: Pick<ReadsHandler, "getNetworkSettings">,
): Promise<void> {
  try {
    const existing = await storage.get<NetworkSettings>(NETWORK_SETTINGS_KEY);
    if (existing !== null) return;

    const gatewayUrl = await resolveInitialGatewayUrl();
    const settings = await reads.getNetworkSettings();
    // The probe takes a while; settings the user saved meanwhile win.
    await updateStored(storage, NETWORK_SETTINGS_KEY, (current) =>
      current === null ? { ...settings, gatewayUrl } : undefined,
    );
  } catch {
    // Never block startup over a first-run gateway probe.
  }
}
