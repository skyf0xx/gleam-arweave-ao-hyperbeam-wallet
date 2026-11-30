import { sitePageUrl, type RuntimePort } from "@gleam/core";
import type { ConnectTarget } from "../../../app-platform/types";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { usePlatform } from "../../../app-platform/context";
import { useT } from "../../../i18n";
import { DEVICE_NAMES } from "../../../approval/device-panels";

export interface ConnectDeviceProps {
  device: ConnectTarget;
  runtime: RuntimePort;
  onBack: () => void;
  onConnected: () => void;
}

/** The shell's connect view for `device`, as a screen of its own. */
export function ConnectDevice({ device, runtime, onBack, onConnected }: ConnectDeviceProps) {
  const t = useT();
  const { hardwareWallets, buildInfo } = usePlatform();
  const View = hardwareWallets.connectViews[device];
  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader
        title={device === "airgap" ? t("onboarding.addAirgapWallet") : t("onboarding.connectDevice", { device: DEVICE_NAMES[device] })}
        onBack={onBack}
      />
      <div className="flex flex-1 flex-col gap-5 px-6 phone:px-5 py-6">
        {View ? <View runtime={runtime} onConnected={onConnected} /> : null}
        {device === "airgap" ? (
          <Button
            variant="link"
            size="bare"
            className="self-start"
            onClick={() => window.open(sitePageUrl("airgap", buildInfo.version), "_blank", "noopener,noreferrer")}
          >
            {t("airgap.learnMore")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
