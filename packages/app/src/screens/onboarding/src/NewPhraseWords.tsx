import { useEffect, useState } from "react";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { CheckIcon, CopyIcon } from "@gleam/ui/src/primitives/copy-icons.tsx";
import { RiskNotice } from "@gleam/ui/src/primitives/risk-notice.tsx";
import { useCopiedFlag } from "@gleam/ui/src/primitives/use-copy.ts";
import { StepColumn, StepIntro } from "@gleam/ui/src/components/onboarding/index.ts";
import { usePlatform } from "../../../app-platform/context";
import { useT } from "../../../i18n";

export interface NewPhraseWordsProps {
  words: readonly string[];
  onBack: () => void;
  onContinue: () => void;
}

/** Shows a new phrase to write down or copy. */
export function NewPhraseWords({ words, onBack, onContinue }: NewPhraseWordsProps) {
  const t = useT();
  const { copied, flash } = useCopiedFlag(1500);
  const [onClipboard, setOnClipboard] = useState(false);

  // A screenshot of the phrase is often synced to a photo backup.
  const { secureScreen } = usePlatform();
  useEffect(() => secureScreen?.protect(), [secureScreen]);

  const copy = async () => {
    try {
      // One line, since a password field keeps only the first.
      await navigator.clipboard.writeText(words.join(" "));
    } catch {
      // The button doesn't say "Copied", and the words are still on screen.
      return;
    }
    flash();
    setOnClipboard(true);
  };

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("onboarding.createWallet")} onBack={onBack} />
      <StepColumn>
        <StepIntro title={t("onboarding.phraseSaveTitle")} />
        <ol className="grid grid-cols-3 gap-x-2 gap-y-1">
          {words.map((word, index) => (
            <li key={index} className="flex items-baseline gap-2 py-1.5">
              <span aria-hidden="true" className="w-4 flex-shrink-0 select-none text-right text-caption tabular-nums text-faint">
                {index + 1}
              </span>
              <span className="font-mono text-label font-medium text-foreground">{word}</span>
            </li>
          ))}
        </ol>
        <ScreenFooter>
          <RiskNotice>{t(onClipboard ? "onboarding.phraseClipboard" : "onboarding.backupWarning")}</RiskNotice>
          <Button type="button" variant="secondary" onClick={() => void copy()}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? t("onboarding.copied") : t("onboarding.phraseCopy")}
          </Button>
          <Button type="button" onClick={onContinue}>
            {t("common.keyfileContinue")}
          </Button>
        </ScreenFooter>
      </StepColumn>
    </div>
  );
}
