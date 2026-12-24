import { OptionRow } from "@gleam/ui/src/primitives/option-list.tsx";
import { OptionScreen } from "./OptionScreen";
import { useT } from "../../../i18n";

/** What a new wallet is backed up with. The keyfile comes first: it's the default. */
export interface CreateChoiceProps {
  onBack: () => void;
  onKeyfile: () => void;
  onPhrase: () => void;
}

export function CreateChoice({ onBack, onKeyfile, onPhrase }: CreateChoiceProps) {
  const t = useT();
  return (
    <OptionScreen title={t("onboarding.createWallet")} onBack={onBack}>
      <OptionRow title={t("onboarding.keyfileOption")} description={t("onboarding.createKeyfileHint")} onClick={onKeyfile} />
      <OptionRow title={t("onboarding.phraseOption")} description={t("onboarding.createPhraseHint")} onClick={onPhrase} />
    </OptionScreen>
  );
}
