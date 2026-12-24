import { useId, useState } from "react";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { ChevronIcon } from "@gleam/ui/src/primitives/chevron-icon.tsx";
import { RiskNotice } from "@gleam/ui/src/primitives/risk-notice.tsx";
import { StepColumn, StepIntro } from "@gleam/ui/src/components/onboarding/index.ts";
import { useT } from "../../../i18n";
import { NewPhraseWords } from "./NewPhraseWords";

/**
 * Create wallet — the wallet is saved, and this offers its two backups or
 * neither, with one button for the chosen option. The phrase is gone once
 * this step is left; the keyfile can be downloaded later too.
 */
export interface BackupProps {
  words: readonly string[];
  onBack: () => void;
  onDownload: () => void;
  canDownload: boolean;
  downloading: boolean;
  savedAs: string | null;
  downloadError: string | null;
  onContinue: () => void;
}

const CHOICES = ["phrase", "keyfile", "later"] as const;
type Choice = (typeof CHOICES)[number];

export function Backup({ words, onBack, onDownload, canDownload, downloading, savedAs, downloadError, onContinue }: BackupProps) {
  const t = useT();
  const selectId = useId();
  const [choice, setChoice] = useState<Choice>("phrase");
  const [showingPhrase, setShowingPhrase] = useState(false);

  if (showingPhrase) return <NewPhraseWords words={words} onBack={() => setShowingPhrase(false)} onContinue={onContinue} />;

  const copy: Record<Choice, { title: string; body: string }> = {
    phrase: { title: t("onboarding.phraseOption"), body: t("onboarding.backupPhraseBody") },
    keyfile: { title: t("onboarding.keyfileOption"), body: t("onboarding.backupKeyfileBody") },
    later: { title: t("onboarding.backupLater"), body: t("onboarding.backupLaterBody") },
  };

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("onboarding.createWallet")} onBack={onBack} />
      <StepColumn>
        <StepIntro title={t("onboarding.backupReadyTitle")} />
        <div className="flex flex-col gap-2">
          <label htmlFor={selectId} className="text-label font-medium text-foreground">
            {t("onboarding.backupOptions")}
          </label>
          <div className="relative">
            <select
              id={selectId}
              value={choice}
              onChange={(event) => setChoice(event.target.value as Choice)}
              className="h-11 w-full cursor-pointer appearance-none truncate rounded-lg border border-line bg-background pl-3.5 pr-10 text-body font-medium text-foreground focus:border-foreground/25 focus:outline-none"
            >
              {CHOICES.map((id) => (
                <option key={id} value={id}>
                  {copy[id].title}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted">
              <ChevronIcon open={false} />
            </span>
          </div>
          <p aria-live="polite" className="pt-1 text-label leading-relaxed text-muted">
            {copy[choice].body}
          </p>
        </div>
        {choice === "keyfile" && savedAs ? (
          <p className="break-words text-caption text-muted">{t("common.keyfileSavedAs", { name: savedAs })}</p>
        ) : null}
        {choice === "keyfile" && downloadError ? (
          <p role="alert" className="text-caption leading-relaxed text-warning">
            {downloadError}
          </p>
        ) : null}
        <ScreenFooter>
          {choice === "keyfile" && savedAs ? <RiskNotice>{t("onboarding.backupWarning")}</RiskNotice> : null}
          {choice === "phrase" ? (
            <Button type="button" onClick={() => setShowingPhrase(true)}>
              {t("onboarding.backupPhraseShow")}
            </Button>
          ) : choice === "keyfile" && !savedAs ? (
            <Button type="button" onClick={onDownload} disabled={downloading || !canDownload}>
              {downloading ? t("common.keyfileSaving") : t("common.keyfileTitle")}
            </Button>
          ) : (
            <Button type="button" onClick={onContinue}>
              {t("common.keyfileContinue")}
            </Button>
          )}
        </ScreenFooter>
      </StepColumn>
    </div>
  );
}
