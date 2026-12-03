import { OptionRow } from "@gleam/ui/src/primitives/option-list.tsx";
import { InlineError } from "@gleam/ui/src/primitives/inline-error.tsx";
import { usePlatform } from "../../../app-platform/context";
import { hardwareChoices } from "../../../app-platform/hardware";
import type { ConnectTarget } from "../../../app-platform/types";
import { DeviceRow } from "./HardwareChoice";
import { OptionScreen } from "./OptionScreen";
import { useT } from "../../../i18n";

/**
 * The ways to bring in a wallet the user already has, one row per kind:
 * import a key, pair a device that keeps it, or watch an address. Import
 * and hardware each open their own screen, and their hints name every
 * option there, so the list stays short without hiding any way in. A shell
 * with only one device offers that device here instead. Shown after
 * Welcome's "I already have a wallet", and as part of `AddWalletStart`.
 */
export interface ExistingWalletOptionsProps {
  onChooseImport: () => void;
  onChooseHardware: () => void;
  onConnect: (device: ConnectTarget) => void;
  onWatch: () => void;
  /** Airgap mode is on: only a keyfile or phrase can sign there, so the watch and device options are hidden. */
  airgapped?: boolean;
}

export function ExistingWalletOptions({ onChooseImport, onChooseHardware, onConnect, onWatch, airgapped = false }: ExistingWalletOptionsProps) {
  const t = useT();
  const { capabilities } = usePlatform();
  const devices = airgapped ? [] : hardwareChoices(capabilities);
  return (
    <>
      <OptionRow title={t("onboarding.importWallet")} description={t("onboarding.importHint")} onClick={onChooseImport} />
      {devices.length === 1 ? <DeviceRow device={devices[0]!} onConnect={onConnect} /> : null}
      {devices.length > 1 ? (
        <OptionRow
          title={t("onboarding.hardwareWallet")}
          description={t(devices.includes("ledger") ? "onboarding.hardwareHint" : "onboarding.hardwareHintQr")}
          onClick={onChooseHardware}
        />
      ) : null}
      {airgapped ? null : (
        <OptionRow title={t("onboarding.watchAddress")} description={t("onboarding.watchOptionHint")} onClick={onWatch} />
      )}
    </>
  );
}

/** The vault backup in the user's cloud account, offered where the shell can reach one. */
export interface RestoreOption {
  /** "Google" or "iCloud". */
  account: string;
  onRestore: () => void;
  /** Signing in and looking for the backup. */
  busy: boolean;
  error?: string;
}

export interface ExistingWalletProps extends ExistingWalletOptionsProps {
  onBack: () => void;
  restore?: RestoreOption;
}

export function ExistingWallet({ onBack, restore, ...options }: ExistingWalletProps) {
  const t = useT();
  return (
    <OptionScreen title={t("onboarding.useExistingWallet")} onBack={onBack} busy={restore?.busy}>
      {restore ? (
        <>
          <OptionRow
            title={t("backup.restoreFrom", { account: restore.account })}
            description={t("backup.restoreHint")}
            disabled={restore.busy}
            onClick={restore.onRestore}
          />
          {restore.error ? <InlineError>{restore.error}</InlineError> : null}
        </>
      ) : null}
      <ExistingWalletOptions {...options} />
    </OptionScreen>
  );
}
