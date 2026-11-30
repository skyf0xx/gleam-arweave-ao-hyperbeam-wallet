import { useEffect, useMemo, useState } from "react";
import { readSecurityPhrase, suggestSecurityPhrase, type RuntimePort, type SecurityPhrase } from "@gleam/core";
import { SecurityPhraseMark, SecurityPhrasePicker } from "@gleam/ui/src/components/security-phrase/index.ts";
import { SkeletonRow } from "@gleam/ui/src/components/wallet/index.ts";
import { ActionRow } from "@gleam/ui/src/primitives/setting-rows.tsx";
import { securityPhraseIconSvg } from "../../../security-phrase-icon";
import { loadSecurityPhrase } from "../../../security-phrase";
import { useAddressIdentity } from "../../../address-identity";
import { useT } from "../../../i18n";
import { errorText } from "../../../i18n/errors";
import { ButtonPair } from "@gleam/ui/src/primitives/button-pair.tsx";

type SectionState =
  | { kind: "loading" }
  | { kind: "showing"; phrase: SecurityPhrase | null }
  | { kind: "editing"; phrase: SecurityPhrase | null; draft: SecurityPhrase; saving: boolean; error?: string };

/** Lock & unlock's anti-phishing phrase: shown, set up, or changed in place. */
export function SecurityPhraseSection({ runtime }: { runtime: RuntimePort }) {
  const t = useT();
  const { refresh: refreshAddressIdentity } = useAddressIdentity();
  const [state, setState] = useState<SectionState>({ kind: "loading" });
  const shownWord =
    state.kind === "editing" ? readSecurityPhrase(state.draft)?.word : state.kind === "showing" ? state.phrase?.word : undefined;
  const icon = useMemo(() => (shownWord ? securityPhraseIconSvg(shownWord) : undefined), [shownWord]);

  useEffect(() => {
    let cancelled = false;
    void loadSecurityPhrase(runtime).then((phrase) => {
      if (!cancelled) setState({ kind: "showing", phrase });
    });
    return () => {
      cancelled = true;
    };
  }, [runtime]);

  const save = async (phrase: SecurityPhrase | null, draft: SecurityPhrase) => {
    setState({ kind: "editing", phrase, draft, saving: true });
    try {
      await runtime.send<SecurityPhrase, void>({ type: "setSecurityPhrase", payload: draft });
      refreshAddressIdentity();
      setState({ kind: "showing", phrase: readSecurityPhrase(draft) });
    } catch (error) {
      setState({
        kind: "editing",
        phrase,
        draft,
        saving: false,
        error: errorText(error),
      });
    }
  };

  return (
    <div>
      {state.kind === "loading" ? (
        <SkeletonRow />
      ) : state.kind === "editing" ? (
        <form
          className="flex flex-col gap-4 pb-3 pt-3.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (readSecurityPhrase(state.draft) && !state.saving) void save(state.phrase, state.draft);
          }}
        >
          <span className="text-label font-semibold text-foreground">{t("lockSettings.phraseTitle")}</span>
          <SecurityPhrasePicker
            value={state.draft}
            iconSvg={icon}
            onChange={(draft) => setState({ ...state, draft, error: undefined })}
            disabled={state.saving}
            errorMessage={state.error ?? (readSecurityPhrase(state.draft) ? undefined : t("lockSettings.phraseInvalid"))}
          />
          <ButtonPair
            cancelLabel={t("lockSettings.cancel")}
            onCancel={() => setState({ kind: "showing", phrase: state.phrase })}
            cancelDisabled={state.saving}
            confirmLabel={state.saving ? t("lockSettings.saving") : t("lockSettings.save")}
            confirmType="submit"
            confirmDisabled={state.saving || !readSecurityPhrase(state.draft)}
          />
        </form>
      ) : state.phrase && icon ? (
        // Stacked so a long phrase never squeezes the explanation beside it.
        <div className="flex flex-col gap-2.5 py-3.5 phone:py-2.5">
          <div className="flex flex-col gap-0.5">
            <span className="text-label font-semibold text-foreground">{t("lockSettings.phraseTitle")}</span>
            <span className="text-caption text-muted">{t("lockSettings.phraseExplain")}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <SecurityPhraseMark phrase={state.phrase} iconSvg={icon} />
            <button
              type="button"
              onClick={() => setState({ kind: "editing", phrase: state.phrase, draft: state.phrase!, saving: false })}
              className="-mr-2 rounded-md px-2 py-1 text-label font-medium text-muted hover:bg-hover hover:text-foreground phone:-my-2.5 phone:-mr-3 phone:flex phone:min-h-11 phone:items-center phone:px-3"
            >
              {t("lockSettings.change")}
            </button>
          </div>
        </div>
      ) : (
        <ActionRow
          title={t("lockSettings.phraseSetUp")}
          description={t("lockSettings.phraseSetUpHint")}
          onClick={() => setState({ kind: "editing", phrase: null, draft: suggestSecurityPhrase(), saving: false })}
        />
      )}
    </div>
  );
}
