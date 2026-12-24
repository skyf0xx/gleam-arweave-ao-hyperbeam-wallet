import { useState, type ReactNode } from "react";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { StepColumn, StepDots } from "@gleam/ui/src/components/onboarding/index.ts";
import { useT } from "../../../i18n";
import { NewPhraseWords } from "./NewPhraseWords";

/**
 * Create wallet — the wallet is saved, and this offers its two backups.
 * The phrase is gone once this step is left; the keyfile can be downloaded
 * later too. Backup is never forced: "I'll back this up later" reveals the
 * same "Continue to wallet" that using either backup does.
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

export function Backup({ words, onBack, onDownload, canDownload, downloading, savedAs, downloadError, onContinue }: BackupProps) {
  const t = useT();
  const [showingPhrase, setShowingPhrase] = useState(false);
  const [phraseSeen, setPhraseSeen] = useState(false);
  const [skipped, setSkipped] = useState(false);

  if (showingPhrase) return <NewPhraseWords words={words} onDone={() => setShowingPhrase(false)} />;

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("onboarding.createWallet")} onBack={onBack} subtitle={<StepDots total={2} current={2} />} />
      <StepColumn>
        <h1 className="text-center text-h3 font-semibold tracking-tight text-foreground">{t("onboarding.backupReadyTitle")}</h1>
        <section className="flex flex-col gap-5">
          <h2 className="text-label font-semibold text-foreground">{t("onboarding.backupOptions")}</h2>
          <BackupOption body={t("onboarding.backupPhraseBody")}>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setPhraseSeen(true);
                setShowingPhrase(true);
              }}
            >
              {t("onboarding.backupPhraseShow")}
            </Button>
          </BackupOption>
          <BackupOption body={t("onboarding.backupKeyfileBody")}>
            <Button type="button" variant="secondary" onClick={onDownload} disabled={downloading || !canDownload}>
              {downloading ? t("common.keyfileSaving") : t("common.keyfileTitle")}
            </Button>
            {savedAs ? <p className="break-words text-caption text-muted">{t("common.keyfileSavedAs", { name: savedAs })}</p> : null}
            {downloadError ? (
              <p role="alert" className="text-caption leading-relaxed text-warning">
                {downloadError}
              </p>
            ) : null}
          </BackupOption>
        </section>
        <ScreenFooter>
          <p className="text-label font-bold leading-relaxed text-foreground">{t("onboarding.backupWarning")}</p>
          {savedAs || phraseSeen || skipped ? (
            <Button type="button" onClick={onContinue}>
              {t("common.keyfileContinue")}
            </Button>
          ) : (
            <Button type="button" variant="link" size="bare" className="self-center p-1 phone:min-h-11 phone:px-4" onClick={() => setSkipped(true)}>
              {t("common.keyfileSkip")}
            </Button>
          )}
        </ScreenFooter>
      </StepColumn>
    </div>
  );
}

function BackupOption({ body, children }: { body: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-label leading-relaxed text-muted">{body}</p>
      {children}
    </div>
  );
}
