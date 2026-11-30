import { useState } from "react";
import { termsUrl, type RuntimePort } from "@gleam/core";
import { Beam } from "@gleam/ui/src/primitives/beam.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { InlineError } from "@gleam/ui/src/primitives/inline-error.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { StepColumn, StepIntro } from "@gleam/ui/src/components/onboarding/index.ts";

import { useT } from "../../../i18n";
import { errorText } from "../../../i18n/errors";

export interface TermsGateProps {
  runtime: RuntimePort;
  onAccepted: () => void;
}

/**
 * Shown before onboarding and unlock until this device agrees to the
 * current Terms of Use. The box starts unticked: agreement is something
 * the person does, which is what makes it a record of consent.
 */
export function TermsGate({ runtime, onAccepted }: TermsGateProps) {
  const t = useT();
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async () => {
    setSaving(true);
    setError(null);
    try {
      await runtime.send<void, void>({ type: "acceptTerms", payload: undefined });
      onAccepted();
    } catch (failure) {
      setError(errorText(failure));
      setSaving(false);
    }
  };

  const points = [
    [t("terms.keysTitle"), t("terms.keysBody")],
    [t("terms.finalTitle"), t("terms.finalBody")],
    [t("terms.updatesTitle"), t("terms.updatesBody")],
  ];

  return (
    <div className="flex min-h-full flex-col">
      <StepColumn>
        <Beam className="h-0.5 rounded-none" />
        <StepIntro title={t("terms.title")} body={t("terms.intro")} />
        <ul className="flex list-disc flex-col gap-4 pl-5 text-body leading-relaxed text-muted">
          {points.map(([title, body]) => (
            <li key={title}>
              <span className="font-semibold text-foreground">{title}</span> {body}
            </li>
          ))}
        </ul>
        <a href={termsUrl()} target="_blank" rel="noopener noreferrer" className="w-fit text-body font-semibold text-foreground underline">
          {t("terms.readTerms")}
        </a>
        <ScreenFooter>
          <label className="flex items-start gap-2.5 text-body text-foreground">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 accent-foreground phone:h-5 phone:w-5"
            />
            {t("terms.agree")}
          </label>
          {error ? <InlineError size="label">{error}</InlineError> : null}
          <Button type="button" disabled={!agreed || saving} onClick={() => void accept()}>
            {t("terms.continue")}
          </Button>
        </ScreenFooter>
      </StepColumn>
    </div>
  );
}
