import { useState } from "react";
import type { RuntimePort } from "@gleam/core";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { cn } from "@gleam/ui/src/primitives/cn.ts";
import { StepForm, StepIntro } from "@gleam/ui/src/components/onboarding/index.ts";
import { FigurePlaceholder } from "@gleam/ui/src/components/wallet/FigurePlaceholder.tsx";
import { MemorableAddress } from "@gleam/ui/src/components/wallet/index.ts";
import { useAddressIdentity } from "../../../address-identity";
import { useT } from "../../../i18n";
import { formatAtomicAsDisplay, formatWinstonAsAr } from "../../main-screen/src/formatWinston";
import {
  isStandardSeedsRecommended,
  preselectedWallet,
  useAddressFunds,
  type AddressFunds,
  type WalletChoice,
} from "./address-funds";
import type { PhraseCandidate, PhraseCandidates } from "./phrase-candidates";

export interface ConfirmWalletProps {
  runtime: RuntimePort;
  candidates: PhraseCandidates;
  /** The pick to return to when Back from the password step comes here again. */
  initialChoice?: WalletChoice;
  onBack: () => void;
  onConfirm: (candidate: PhraseCandidate) => void;
}

/**
 * One phrase gives two unrelated addresses, one per wallet standard.
 * Shows both with what each holds so the person picks the one with their
 * funds. The spec forbids guessing the standard from the phrase.
 */
export function ConfirmWallet({ runtime, candidates, initialChoice, onBack, onConfirm }: ConfirmWalletProps) {
  const t = useT();
  const [picked, setPicked] = useState<WalletChoice | null>(initialChoice ?? null);
  const classicFunds = useAddressFunds(runtime, candidates.classic.address);
  // Reads nothing when the phrase has no Standard Seeds key.
  const standardFunds = useAddressFunds(runtime, candidates.standard?.address ?? null);

  const { standard } = candidates;
  const recommended = isStandardSeedsRecommended(classicFunds.data, standardFunds.data);
  // With no Standard Seeds key, classic is the only wallet to offer.
  const choice = picked ?? (standard ? preselectedWallet(classicFunds.data, standardFunds.data) : "classic");
  const options = [
    { choice: "classic" as const, label: t("onboarding.schemeClassic"), candidate: candidates.classic, funds: classicFunds },
    ...(standard
      ? [{ choice: "standard-seeds" as const, label: t("onboarding.schemeStandardSeeds"), candidate: standard, funds: standardFunds }]
      : []),
  ];
  const chosen = options.find((option) => option.choice === choice);

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("onboarding.importWallet")} onBack={onBack} />
      <StepForm
        onSubmit={(event) => {
          event.preventDefault();
          if (chosen) onConfirm(chosen.candidate);
        }}
      >
        <StepIntro
          title={t("onboarding.confirmWalletTitle")}
          body={standard ? t("onboarding.confirmWalletBody") : undefined}
        />
        <div role="radiogroup" aria-label={t("onboarding.confirmWalletTitle")} className="flex flex-col gap-2">
          {options.map((option) => (
            <WalletOption
              key={option.choice}
              label={option.label}
              address={option.candidate.address}
              funds={option.funds.data}
              failed={option.funds.isError}
              checked={choice === option.choice}
              recommended={recommended && option.choice === "standard-seeds"}
              onSelect={() => setPicked(option.choice)}
            />
          ))}
        </div>
        {standard ? null : (
          <div className="flex flex-col gap-0.5 px-4">
            <span className="text-body font-semibold text-foreground">{t("onboarding.schemeStandardSeeds")}</span>
            <p role="alert" className="text-body leading-relaxed text-warning">
              {t("onboarding.phraseInvalidAccount")}
            </p>
          </div>
        )}
        <ScreenFooter className="mt-auto">
          <Button type="submit" disabled={!chosen}>
            {t("onboarding.continue")}
          </Button>
        </ScreenFooter>
      </StepForm>
    </div>
  );
}

interface WalletOptionProps {
  label: string;
  address: string;
  funds: AddressFunds | undefined;
  failed: boolean;
  checked: boolean;
  recommended: boolean;
  onSelect: () => void;
}

function WalletOption({ label, address, funds, failed, checked, recommended, onSelect }: WalletOptionProps) {
  const t = useT();
  const { emphasisPick } = useAddressIdentity();
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 rounded-xl p-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-foreground/30",
        checked && "bg-mist",
      )}
    >
      <input type="radio" name="wallet-scheme" className="sr-only" checked={checked} onChange={onSelect} />
      <RadioMark checked={checked} />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-body font-semibold text-foreground">{label}</span>
            {recommended ? (
              <span className="whitespace-nowrap rounded-full bg-foreground/10 px-2 py-0.5 text-caption font-semibold text-foreground">
                {t("onboarding.schemeRecommended")}
              </span>
            ) : null}
          </div>
          <MemorableAddress address={address} emphasisPick={emphasisPick} />
        </div>
        <div className="flex gap-7">
          <Stat label="AR" value={funds ? formatWinstonAsAr(funds.ar) : undefined} failed={failed} />
          <Stat
            label="AO"
            value={funds ? (funds.ao ? formatAtomicAsDisplay(funds.ao.quantity, funds.ao.denomination) : "0") : undefined}
            failed={failed}
          />
          <Stat
            label={t("onboarding.fundsActivity")}
            value={
              funds ? (funds.hasActivity ? t("onboarding.fundsActivityYes") : t("onboarding.fundsActivityNone")) : undefined
            }
            failed={failed}
          />
        </div>
      </div>
    </label>
  );
}

/** A figure not read yet shimmers in place; one that couldn't be read is a dash, never a stand-in 0. */
function Stat({ label, value, failed }: { label: string; value: string | undefined; failed: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-caption text-muted">{label}</span>
      <span className="text-body tabular-nums text-foreground">
        {value !== undefined ? value : failed ? "—" : <FigurePlaceholder>0.0000</FigurePlaceholder>}
      </span>
    </div>
  );
}

function RadioMark({ checked }: { checked: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" className="mt-px flex-none">
      {checked ? (
        <>
          <circle cx="10" cy="10" r="9" className="fill-foreground" />
          <path
            d="M6 10.4l2.6 2.6L14 7.6"
            fill="none"
            className="stroke-background"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <circle cx="10" cy="10" r="8.25" fill="none" className="stroke-faint" strokeWidth="1.5" />
      )}
    </svg>
  );
}
