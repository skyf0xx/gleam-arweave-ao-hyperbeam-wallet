import { useEffect, useState } from "react";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { Beam } from "@gleam/ui/src/primitives/beam.tsx";
import { StepColumn, StepIntro } from "@gleam/ui/src/components/onboarding/index.ts";
import { useT } from "../../../i18n";
import { createPhrase, type NewPhrase } from "./new-phrase";
import type { DeriveStandardSeedKey } from "./standard-seed-key";

const HIDDEN_WORD = "••••••";

export interface WritePhraseProps {
  /** `null` until one is created, which this screen does when it opens. */
  phrase: NewPhrase | null;
  onCreated: (phrase: NewPhrase) => void;
  onBack: () => void;
  onContinue: () => void;
  derive: DeriveStandardSeedKey;
}

/** Shows a new phrase to write down. The words stay out of the page until the person asks to see them. */
export function WritePhrase({ phrase, onCreated, onBack, onContinue, derive }: WritePhraseProps) {
  const t = useT();
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (phrase || failed) return;
    const controller = new AbortController();
    createPhrase(derive, controller.signal).then(
      (created) => {
        if (!controller.signal.aborted) onCreated(created);
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [phrase, failed, derive, onCreated]);

  const generating = !phrase && !failed;
  const action = (() => {
    if (failed) return { label: t("approval.tryAgain"), onClick: () => setFailed(false) };
    if (!phrase) return { label: t("onboarding.phraseGenerating") };
    if (!shown) return { label: t("onboarding.phraseShow"), onClick: () => setShown(true) };
    return { label: t("onboarding.phraseWritten"), onClick: onContinue };
  })();

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("onboarding.createWallet")} onBack={onBack} />
      <StepColumn>
        <StepIntro aria-live="polite" title={t(generating ? "onboarding.phraseGenerating" : "onboarding.phraseWriteTitle")} />
        {phrase ? (
          <ol className="grid grid-cols-3 gap-x-2 gap-y-1">
            {phrase.words.map((word, index) => (
              <li key={index} className="flex items-baseline gap-2 py-1.5">
                <span className="w-4 flex-shrink-0 text-right text-caption tabular-nums text-faint">{index + 1}</span>
                <span className="font-mono text-label font-medium text-foreground">
                  {shown ? word : <span aria-hidden="true">{HIDDEN_WORD}</span>}
                </span>
              </li>
            ))}
          </ol>
        ) : null}
        {generating ? <Beam className="gleam-loading-sweep" /> : null}
        {failed ? (
          <p role="alert" className="text-caption leading-relaxed text-warning">
            {t("onboarding.phraseCreateFailed")}
          </p>
        ) : null}
        <ScreenFooter>
          <Button type="button" disabled={!action.onClick} onClick={action.onClick}>
            {action.label}
          </Button>
        </ScreenFooter>
      </StepColumn>
    </div>
  );
}
