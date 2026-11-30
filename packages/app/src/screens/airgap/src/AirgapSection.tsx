import { useState } from "react";
import { sitePageUrl, type RuntimePort } from "@gleam/core";
import { SkeletonRow } from "@gleam/ui/src/components/wallet/index.ts";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { ToggleRow } from "@gleam/ui/src/primitives/setting-rows.tsx";
import { usePlatform } from "../../../app-platform/context";
import type { BiometricUnlockPort } from "../../../app-platform/types";
import { useT } from "../../../i18n";
import { errorText } from "../../../i18n/errors";
import { DisableAirgapSheet } from "./DisableAirgapSheet";
import { EnableAirgapSheet } from "./EnableAirgapSheet";
import { useAirgapMode, useSetAirgapMode } from "./useAirgapMode";

export interface AirgapSectionProps {
  runtime: RuntimePort;
  sheetContainer: HTMLElement | null;
  biometrics?: BiometricUnlockPort;
}

/** Security's Airgap mode switch. Each direction asks first in a sheet. */
export function AirgapSection({ runtime, sheetContainer, biometrics }: AirgapSectionProps) {
  const t = useT();
  const platform = usePlatform();
  const enabled = useAirgapMode(runtime, true);
  const setMode = useSetAirgapMode(runtime);
  const [sheet, setSheet] = useState<"enable" | "disable" | null>(null);

  const openGuide = () => window.open(sitePageUrl("airgap", platform.buildInfo.version), "_blank", "noopener,noreferrer");

  return (
    <div>
      {enabled === undefined ? (
        <SkeletonRow />
      ) : (
        <ToggleRow
          title={t("airgap.mode")}
          description={t("airgap.toggleHint")}
          checked={enabled}
          disabled={setMode.isPending}
          onToggle={() => {
            setMode.reset();
            setSheet(enabled ? "disable" : "enable");
          }}
        />
      )}
      <Button variant="link" size="bare" onClick={openGuide}>
        {t("airgap.learnMore")}
      </Button>
      <EnableAirgapSheet
        open={sheet === "enable"}
        onOpenChange={(open) => setSheet(open ? "enable" : null)}
        container={sheetContainer}
        busy={setMode.isPending}
        error={setMode.isError ? errorText(setMode.error) : null}
        onLearnMore={openGuide}
        onConfirm={() => setMode.mutate({ enabled: true }, { onSuccess: () => setSheet(null) })}
      />
      <DisableAirgapSheet
        open={sheet === "disable"}
        onOpenChange={(open) => setSheet(open ? "disable" : null)}
        container={sheetContainer}
        biometrics={biometrics}
        onTurnOff={async (password) => {
          await setMode.mutateAsync({ enabled: false, password });
        }}
      />
    </div>
  );
}
