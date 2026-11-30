import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { OptionRow, OptionSection } from "@gleam/ui/src/primitives/option-list.tsx";
import { InlineError } from "@gleam/ui/src/primitives/inline-error.tsx";
import { usePlatform } from "../../../app-platform/context";
import { hasHardwareWallet } from "../../../app-platform/hardware";
import { useT } from "../../../i18n";

/**
 * The ways to bring in a wallet the user already has, grouped by where its
 * key ends up: imported onto this device, or kept on another device that
 * signs (a hardware wallet or a phone in Airgap mode alike). Watching
 * brings no key, so it comes last under no heading; a heading over a
 * single self-explanatory row only adds reading. Shown after Welcome's
 * "I already have a wallet", and as part of `AddWalletStart`.
 */
export interface ExistingWalletOptionsProps {
  onImport: () => void;
  onImportPhrase: () => void;
  onConnectKeystone: () => void;
  onConnectLedger: () => void;
  /** Pairs a phone in Airgap mode, which speaks the Keystone QR protocol. */
  onConnectAirgap: () => void;
  onWatch: () => void;
  /** Airgap mode is on: only a keyfile or phrase can sign there, so the watch and device options are hidden. */
  airgapped?: boolean;
}

export function ExistingWalletOptions({ onImport, onImportPhrase, onConnectKeystone, onConnectLedger, onConnectAirgap, onWatch, airgapped = false }: ExistingWalletOptionsProps) {
  const t = useT();
  const { capabilities } = usePlatform();
  const { ledger, keystone } = capabilities.hardwareWallets;
  return (
    <>
      <OptionSection title={t("onboarding.importKey")}>
        <OptionRow title={t("onboarding.phraseOption")} description={t("onboarding.phraseOptionHint")} onClick={onImportPhrase} />
        <OptionRow title={t("onboarding.keyfileOption")} description={t("onboarding.keyfileOptionHint")} onClick={onImport} />
      </OptionSection>
      {/* Air-gapped pairing speaks the Keystone QR protocol, so it's offered wherever Keystone is. */}
      {!airgapped && hasHardwareWallet(capabilities) ? (
        <OptionSection title={t("onboarding.useHardware")}>
          {ledger ? <OptionRow title="Ledger" description={t("onboarding.ledgerHint")} onClick={onConnectLedger} /> : null}
          {keystone ? (
            <>
              <OptionRow title="Keystone" description={t("onboarding.keystoneHint")} onClick={onConnectKeystone} />
              <OptionRow title={t("common.airgapWallet")} description={t("onboarding.airgapHint")} onClick={onConnectAirgap} />
            </>
          ) : null}
        </OptionSection>
      ) : null}
      {airgapped ? null : (
        <div className="flex flex-col">
          <OptionRow title={t("onboarding.watchAddress")} description={t("onboarding.watchOptionHint")} onClick={onWatch} />
        </div>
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
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("onboarding.useExistingWallet")} onBack={onBack} busy={restore?.busy} />
      <div className="flex flex-1 flex-col gap-6 px-6 phone:px-5 py-6">
        {restore ? (
          <div className="flex flex-col">
            <OptionRow
              title={t("backup.restoreFrom", { account: restore.account })}
              description={t("backup.restoreHint")}
              disabled={restore.busy}
              onClick={restore.onRestore}
            />
            {restore.error ? (
              <InlineError>
                {restore.error}
              </InlineError>
            ) : null}
          </div>
        ) : null}
        <ExistingWalletOptions {...options} />
      </div>
    </div>
  );
}
