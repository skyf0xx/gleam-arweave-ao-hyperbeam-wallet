import type { WalletSummary } from "@gleam/core";
import { AccountAvatar } from "@gleam/ui/src/components/wallet/index.ts";
import { truncateAddress } from "@gleam/ui/src/format/truncate-address.ts";
import { Beam } from "@gleam/ui/src/primitives/beam.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { QrScanIcon } from "@gleam/ui/src/primitives/icons.tsx";
import { RiskNotice } from "@gleam/ui/src/primitives/risk-notice.tsx";
import { useAddressIdentity } from "../../../address-identity";
import { usePlatform } from "../../../app-platform/context";
import { useT } from "../../../i18n";
import { SettingsIcon } from "../../main-screen/src/homeIcons";
import { useDeviceOnline } from "./useDeviceOnline";

export interface AirgapHomeViewProps {
  wallet: WalletSummary;
  onOpenSettings: () => void;
  /** Omitted where the shell can't scan or show the QRs. */
  onScanToSign?: () => void;
  onShowPairingCode?: () => void;
}

/**
 * The home screen while Airgap mode is on. It shows nothing read from the
 * network: balances, prices and activity all need it. The gear is the way
 * back to settings, where the mode turns off.
 */
export function AirgapHomeView({ wallet, onOpenSettings, onScanToSign, onShowPairingCode }: AirgapHomeViewProps) {
  const t = useT();
  const platform = usePlatform();
  const identity = useAddressIdentity();
  const online = useDeviceOnline(platform.connectivity);

  return (
    <div className="flex min-h-full flex-col px-6 pb-6 phone:px-5 phone:pb-[calc(1.25rem+var(--safe-bottom,0px))]">
      <div className="flex items-center justify-between gap-2.5 pt-4 phone:h-16 phone:pt-0">
        <span className="flex min-w-0 items-center gap-2 phone:gap-2.5">
          <AccountAvatar svgMarkup={identity.avatarSvg(wallet.address)} label={t("mainScreen.avatarOf", { name: wallet.name })} size={24} />
          <span className="truncate text-label">{wallet.name}</span>
          <span className="truncate font-mono text-label text-faint">{truncateAddress(wallet.address, 6)}</span>
        </span>
        <button
          type="button"
          aria-label={t("mainScreen.settings")}
          onClick={onOpenSettings}
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-foreground phone:-mr-3 phone:h-11 phone:w-11"
        >
          <SettingsIcon />
        </button>
      </div>
      <Beam className="mt-2" />

      {online ? <RiskNotice className="mt-4">{t("airgap.online")}</RiskNotice> : null}

      <div className="flex flex-1 flex-col justify-center gap-2 py-10">
        <p className="text-label text-muted">{t("airgap.mode")}</p>
        <h1 className="text-display-sm font-semibold text-foreground">{t("airgap.readyTitle")}</h1>
        <p className="text-body text-muted">{t("airgap.readyBody")}</p>
      </div>

      <div className="flex flex-col gap-3">
        <Button disabled={!onScanToSign} onClick={onScanToSign}>
          <QrScanIcon />
          {t("airgap.scanToSign")}
        </Button>
        <Button variant="secondary" disabled={!onShowPairingCode} onClick={onShowPairingCode}>
          {t("airgap.showPairingCode")}
        </Button>
        <p className="pt-2 text-center text-caption text-muted">{t("airgap.keepOffline")}</p>
      </div>
    </div>
  );
}
