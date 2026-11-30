import { useState } from "react";
import { PRIVACY_URL, termsUrl, type RuntimePort } from "@gleam/core";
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
    { icon: <KeyIcon />, title: t("terms.keysTitle"), body: t("terms.keysBody") },
    { icon: <UndoIcon />, title: t("terms.finalTitle"), body: t("terms.finalBody") },
    { icon: <RefreshIcon />, title: t("terms.updatesTitle"), body: t("terms.updatesBody") },
  ];

  return (
    <div className="flex min-h-full flex-col">
      <StepColumn>
        <Beam className="h-0.5 rounded-none" />
        <StepIntro title={t("terms.title")} />
        <ul className="flex flex-col gap-6">
          {points.map(({ icon, title, body }) => (
            <li key={title} className="flex items-center gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-mist text-foreground">{icon}</span>
              <div className="flex flex-col">
                <span className="text-body font-semibold leading-snug text-foreground">{title}</span>
                <span className="text-label leading-snug text-muted">{body}</span>
              </div>
            </li>
          ))}
        </ul>
        <ScreenFooter>
          <label className="flex items-start gap-3 text-label leading-snug text-muted">
            {/* The icon column's width, so the consent text starts on the points' left edge. */}
            <span className="flex w-7 shrink-0 justify-center">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(event) => setAgreed(event.target.checked)}
                className="h-4 w-4 accent-foreground"
              />
            </span>
            <span>
              {t("terms.agree")
                .split(/\{(terms|privacy)\}/)
                .map((part, index) =>
                  part === "terms" || part === "privacy" ? (
                    <a
                      key={part}
                      href={part === "terms" ? termsUrl() : PRIVACY_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-foreground underline"
                    >
                      {t(part === "terms" ? "terms.termsLink" : "terms.privacyLink")}
                    </a>
                  ) : (
                    <span key={index}>{part}</span>
                  ),
                )}
            </span>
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

const ICON_PROPS = {
  width: 15,
  height: 15,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

function KeyIcon() {
  return (
    <svg {...ICON_PROPS}>
      <circle cx="7.5" cy="16.5" r="4.5" />
      <path d="m10.7 13.3 9.3-9.3M17 7l2.5 2.5M14 10l2.5 2.5" />
    </svg>
  );
}

function UndoIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9" />
      <path d="M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2" />
    </svg>
  );
}
