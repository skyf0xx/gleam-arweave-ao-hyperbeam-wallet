import { OptionRow } from "@gleam/ui/src/primitives/option-list.tsx";
import { OptionScreen } from "./OptionScreen";
import { useT } from "../../../i18n";

/** The ways to import a key onto this device. The phrase comes first: more people have one than a keyfile. */
export interface ImportChoiceProps {
  onBack: () => void;
  onImportPhrase: () => void;
  onImport: () => void;
}

export function ImportChoice({ onBack, onImportPhrase, onImport }: ImportChoiceProps) {
  const t = useT();
  return (
    <OptionScreen title={t("onboarding.importWallet")} onBack={onBack}>
      <OptionRow title={t("onboarding.phraseOption")} description={t("onboarding.phraseOptionHint")} onClick={onImportPhrase} />
      <OptionRow title={t("onboarding.keyfileOption")} description={t("onboarding.keyfileOptionHint")} onClick={onImport} />
    </OptionScreen>
  );
}
