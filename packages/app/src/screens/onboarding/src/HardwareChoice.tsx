import { OptionRow } from "@gleam/ui/src/primitives/option-list.tsx";
import { OptionScreen } from "./OptionScreen";
import { usePlatform } from "../../../app-platform/context";
import { hardwareChoices } from "../../../app-platform/hardware";
import type { ConnectTarget } from "../../../app-platform/types";
import { useT } from "../../../i18n";

export interface DeviceRowProps {
  device: ConnectTarget;
  onConnect: (device: ConnectTarget) => void;
}

/** One device that signs for a wallet whose key stays on it. */
export function DeviceRow({ device, onConnect }: DeviceRowProps) {
  const t = useT();
  const [title, description] =
    device === "ledger"
      ? ["Ledger", t("onboarding.ledgerHint")]
      : device === "keystone"
        ? ["Keystone", t("onboarding.keystoneHint")]
        : [t("onboarding.airgapPhone"), t("onboarding.airgapPhoneHint")];
  return <OptionRow title={title} description={description} onClick={() => onConnect(device)} />;
}

export interface HardwareChoiceProps {
  onBack: () => void;
  onConnect: (device: ConnectTarget) => void;
}

export function HardwareChoice({ onBack, onConnect }: HardwareChoiceProps) {
  const t = useT();
  const { capabilities } = usePlatform();
  return (
    <OptionScreen title={t("onboarding.hardwareWallet")} onBack={onBack}>
      {hardwareChoices(capabilities).map((device) => (
        <DeviceRow key={device} device={device} onConnect={onConnect} />
      ))}
    </OptionScreen>
  );
}
