import { isAirgapMode, type AirgapMode, type AirgapModeChange, type StoragePort } from "@gleam/core";
import { AIRGAP_MODE_KEY } from "../storage-keys";

export async function loadAirgapMode(storage: StoragePort): Promise<AirgapMode> {
  const raw = await storage.get<unknown>(AIRGAP_MODE_KEY);
  return { enabled: isAirgapMode(raw) && raw.enabled };
}

/** Turning the mode off sits behind the vault password, so a person holding the unlocked phone can't take it back online. */
export async function saveAirgapMode(
  storage: StoragePort,
  vault: { checkVaultPassword(req: { password: string }): Promise<void> },
  req: AirgapModeChange,
): Promise<void> {
  // Extension-tier params aren't parsed, so anything but `true` turns it off.
  if (req.enabled !== true) await vault.checkVaultPassword({ password: req.password });
  // eslint-disable-next-line gleam/no-storage-read-modify-write -- writes the requested value, not one computed from the stored one
  await storage.set(AIRGAP_MODE_KEY, { enabled: req.enabled === true });
}
