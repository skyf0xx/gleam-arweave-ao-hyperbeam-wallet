import type { AppCapabilities, ConnectTarget } from "./types";

/**
 * The devices the shell can pair, in the order they're offered. A phone in
 * Airgap mode speaks the Keystone QR protocol, so it comes wherever
 * Keystone does.
 */
export function hardwareChoices({ hardwareWallets }: Pick<AppCapabilities, "hardwareWallets">): ConnectTarget[] {
  return [
    ...(hardwareWallets.ledger ? (["ledger"] as const) : []),
    ...(hardwareWallets.keystone ? (["keystone", "airgap"] as const) : []),
  ];
}
