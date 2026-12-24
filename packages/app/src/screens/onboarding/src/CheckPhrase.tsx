import { useEffect, useRef, useState } from "react";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { cn } from "@gleam/ui/src/primitives/cn.ts";
import { StepForm, StepIntro } from "@gleam/ui/src/components/onboarding/index.ts";
import { useT } from "../../../i18n";
import { confirmPhrase, type NewPhrase } from "./new-phrase";
import type { PhraseCandidate } from "./phrase-candidates";
import { fillWords } from "./phrase-grid";
import { PRIVATE_INPUT } from "./private-input";
import type { DeriveStandardSeedKey } from "./standard-seed-key";

// Masks a cell's text without `type="password"`, which would invite the
// browser's password manager to offer to save each word.
const MASKED = "[-webkit-text-security:disc]";

const SEPARATOR = /[\s,;]/u;

export interface CheckPhraseProps {
  phrase: NewPhrase;
  onBack: () => void;
  /** Called with the wallet derived from the entered words. */
  onConfirmed: (candidate: PhraseCandidate) => void;
  derive: DeriveStandardSeedKey;
}

/** Has the person enter their copy of a new phrase, and says which words differ from it. */
export function CheckPhrase({ phrase, onBack, onConfirmed, derive }: CheckPhraseProps) {
  const t = useT();
  const { words } = phrase;
  const [cells, setCells] = useState<string[]>(() => words.map(() => ""));
  const [focused, setFocused] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [pasted, setPasted] = useState(false);
  const [tooMany, setTooMany] = useState<number>();
  const [submitted, setSubmitted] = useState(false);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const abort = useRef<AbortController | null>(null);

  // Leaving the screen mid-check stops the worker.
  useEffect(() => () => abort.current?.abort(), []);

  const update = (next: string[]) => {
    setCells(next);
    setTooMany(undefined);
    setSubmitted(false);
    setFailed(false);
  };

  const place = (at: number, text: string, fromPaste: boolean) => {
    const filled = fillWords(cells, at, text);
    if (!filled) return;
    update(filled.cells);
    setTooMany(filled.foundCount);
    if (fromPaste) setPasted(true);
    inputs.current[filled.focus]?.focus();
  };

  // A word is checked once its box loses focus, so one still being typed isn't flagged. Submitting checks them all.
  const wrong = cells.flatMap((cell, index) =>
    cell && cell !== words[index] && (submitted || focused !== index) ? [index] : [],
  );
  const complete = cells.every((cell) => cell.length > 0) && tooMany === undefined;

  const submit = async () => {
    // Enter submits the form even while the button is disabled.
    if (!complete || checking) return;
    setSubmitted(true);
    if (cells.some((cell, index) => cell !== words[index])) return;
    const controller = new AbortController();
    abort.current = controller;
    setChecking(true);
    setFailed(false);
    try {
      const candidate = await confirmPhrase(cells, phrase, derive, controller.signal);
      if (!controller.signal.aborted) onConfirmed(candidate);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      setChecking(false);
    }
  };

  const errorMessage = (() => {
    if (failed) return t("onboarding.phraseConfirmFailed");
    if (tooMany !== undefined) return t("onboarding.phraseWrongCount", { count: String(tooMany) });
    if (wrong.length === 1) return t("onboarding.phraseWordMismatch", { n: String(wrong[0]! + 1) });
    if (wrong.length > 1) {
      return t("onboarding.phraseWordsMismatch", { list: wrong.map((index) => index + 1).join(", ") });
    }
    return undefined;
  })();

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("onboarding.createWallet")} onBack={onBack} />
      <StepForm
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <StepIntro title={t("onboarding.phraseTitle")} />
          <Button type="button" variant="ghost" size="sm" className="-mr-3 flex-shrink-0" onClick={() => setRevealed((value) => !value)}>
            {revealed ? t("onboarding.phraseHide") : t("onboarding.phraseShow")}
          </Button>
        </div>
        <ol className="grid grid-cols-3 phone:grid-cols-2 gap-2">
          {cells.map((cell, index) => {
            const masked = !(revealed || focused === index);
            const isWrong = wrong.includes(index);
            return (
              <li key={index} className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-caption tabular-nums text-faint"
                >
                  {index + 1}
                </span>
                <input
                  ref={(element) => {
                    inputs.current[index] = element;
                  }}
                  type="text"
                  {...PRIVATE_INPUT}
                  aria-label={t("onboarding.phraseWordLabel", { n: String(index + 1), total: String(cells.length) })}
                  aria-invalid={isWrong}
                  readOnly={checking}
                  value={cell}
                  data-masked={masked}
                  onFocus={() => setFocused(index)}
                  onBlur={() => setFocused((current) => (current === index ? null : current))}
                  onPaste={(event) => {
                    event.preventDefault();
                    if (!checking) place(index, event.clipboardData.getData("text"), true);
                  }}
                  onChange={(event) => {
                    const value = event.target.value;
                    // Mobile keyboards can paste through `change` without a
                    // paste event, so separators are handled here too.
                    if (SEPARATOR.test(value)) place(index, value, value.trim().split(SEPARATOR).length > 1);
                    else update(cells.map((current, position) => (position === index ? value.toLowerCase() : current)));
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Backspace" && cell === "" && index > 0) {
                      event.preventDefault();
                      inputs.current[index - 1]?.focus();
                    }
                  }}
                  className={cn(
                    "w-full rounded-md border border-line bg-background py-2 pl-7 pr-2 font-mono text-label text-foreground focus:border-foreground/25 focus:outline-none",
                    isWrong && "border-warning",
                    masked && MASKED,
                  )}
                />
              </li>
            );
          })}
        </ol>
        {errorMessage ? (
          <p role="alert" className="text-caption leading-relaxed text-warning">
            {errorMessage}
          </p>
        ) : null}
        {pasted ? <p className="text-caption leading-relaxed text-muted">{t("onboarding.phraseClipboard")}</p> : null}
        <ScreenFooter>
          <Button type="submit" disabled={!complete || checking}>
            {checking ? t("onboarding.phraseChecking") : t("onboarding.continue")}
          </Button>
        </ScreenFooter>
      </StepForm>
    </div>
  );
}
