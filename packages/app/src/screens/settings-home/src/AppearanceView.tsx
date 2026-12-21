import type { RuntimePort } from "@gleam/core";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { OptionRow } from "@gleam/ui/src/primitives/option-list.tsx";
import { SelectRow, ToggleRow } from "@gleam/ui/src/primitives/setting-rows.tsx";
import { usePlatform } from "../../../app-platform/context";
import { usePriceTicker } from "../../../price-ticker";
import { useDisplaySettings } from "../../../display-settings";
import { setDappsShown, useDappsShown } from "../../../dapps-shown";
import { LANGUAGES, useLanguage, useT } from "../../../i18n";

export interface AppearanceViewProps {
  runtime: RuntimePort;
  onBack: () => void;
  onOpenDisplayCurrency: () => void;
  onOpenLanguage: () => void;
  onOpenHomeScreen: () => void;
  airgapped?: boolean;
}

export function AppearanceView({
  runtime,
  onBack,
  onOpenDisplayCurrency,
  onOpenLanguage,
  onOpenHomeScreen,
  airgapped = false,
}: AppearanceViewProps) {
  const t = useT();
  const language = useLanguage();
  const { settings: display } = useDisplaySettings(runtime);
  const showPriceTicker = usePlatform().capabilities.priceTicker;
  const { ticker, update: updateTicker } = usePriceTicker(runtime, showPriceTicker);
  const dappsShown = useDappsShown();

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("settingsHome.appearance")} onBack={onBack} />
      <div className="flex flex-col px-6 pb-6 pt-4 phone:px-5">
        <OptionRow
          title={t("settingsHome.currencyTitle")}
          value={airgapped ? t("airgap.disabled") : display?.currency}
          disabled={airgapped}
          onClick={onOpenDisplayCurrency}
        />
        <OptionRow
          title={t("language.title")}
          value={LANGUAGES.find((entry) => entry.code === language)?.name}
          onClick={onOpenLanguage}
        />
        <OptionRow
          title={t("homeScreen.title")}
          value={airgapped ? t("airgap.disabled") : undefined}
          disabled={airgapped}
          onClick={onOpenHomeScreen}
        />
        <ToggleRow
          title={t("settingsHome.showDapps")}
          checked={dappsShown}
          disabled={false}
          onToggle={() => setDappsShown(!dappsShown)}
        />
        {showPriceTicker ? (
          <SelectRow
            title={display ? `${t("settingsHome.priceTicker")} (${display.currency})` : t("settingsHome.priceTicker")}
            value={ticker ?? "none"}
            options={[
              { value: "none", label: t("settingsHome.tickerNone") },
              { value: "AO", label: t("settingsHome.tickerAo") },
              { value: "AR", label: t("settingsHome.tickerAr") },
              { value: "portfolio", label: t("settingsHome.tickerPortfolio") },
            ]}
            disabled={!ticker}
            onChange={(next) => void updateTicker(next)}
          />
        ) : null}
      </div>
    </div>
  );
}
