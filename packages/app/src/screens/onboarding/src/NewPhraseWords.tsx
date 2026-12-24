import { useEffect, useState, type ClipboardEvent } from "react";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { StepColumn, StepIntro } from "@gleam/ui/src/components/onboarding/index.ts";
import { usePlatform } from "../../../app-platform/context";
import { useT } from "../../../i18n";

export interface NewPhraseWordsProps {
  words: readonly string[];
  onDone: () => void;
}

/**
 * Shows a new phrase to write down or copy. One click or long press
 * selects all the words, and only the words, on this screen.
 */
export function NewPhraseWords({ words, onDone }: NewPhraseWordsProps) {
  const t = useT();
  const [copied, setCopied] = useState(false);

  // A screenshot of the phrase is often synced to a photo backup.
  const { secureScreen } = usePlatform();
  useEffect(() => secureScreen?.protect(), [secureScreen]);

  // The browser's own copy would put each word on its own line, and a
  // password field keeps only the first.
  const copyPhrase = (event: ClipboardEvent) => {
    if (window.getSelection()?.isCollapsed !== false) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", words.join(" "));
    setCopied(true);
  };

  return (
    <div className="flex min-h-full select-none flex-col" onCopy={copyPhrase}>
      <ScreenHeader title={t("onboarding.createWallet")} onBack={onDone} />
      <StepColumn>
        <StepIntro title={t("onboarding.phraseWriteTitle")} />
        {/* The phone layout turns selection and its long-press menu off, so both are turned back on here. */}
        <ol className="grid cursor-text select-all grid-cols-3 gap-x-2 gap-y-1 [-webkit-touch-callout:default]">
          {words.map((word, index) => (
            <li key={index} className="flex items-baseline gap-2 py-1.5">
              <span aria-hidden="true" className="w-4 flex-shrink-0 select-none text-right text-caption tabular-nums text-faint">
                {index + 1}
              </span>
              <span className="font-mono text-label font-medium text-foreground">{word}</span>
            </li>
          ))}
        </ol>
        <p role="status" className="text-caption leading-relaxed text-muted empty:hidden">
          {copied ? t("onboarding.phraseClipboard") : null}
        </p>
        <ScreenFooter>
          <Button type="button" onClick={onDone}>
            {t("onboarding.done")}
          </Button>
        </ScreenFooter>
      </StepColumn>
    </div>
  );
}
