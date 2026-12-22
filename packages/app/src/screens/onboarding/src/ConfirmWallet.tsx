import { useState, type ReactNode } from "react";
import type { RuntimePort } from "@gleam/core";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { cn } from "@gleam/ui/src/primitives/cn.ts";
import { StepForm, StepIntro } from "@gleam/ui/src/components/onboarding/index.ts";
import { FigurePlaceholder } from "@gleam/ui/src/components/wallet/FigurePlaceholder.tsx";
import { MemorableAddress } from "@gleam/ui/src/components/wallet/index.ts";
import { useAddressIdentity } from "../../../address-identity";
import { useLocale, useT } from "../../../i18n";
import { formatAtomicAsDisplay, formatWinstonAsAr } from "../../main-screen/src/formatWinston";
import { useWalletState } from "../../activity";
import {
  isStandardSeedsRecommended,
  preselectedWallet,
  useAddressFunds,
  type AddressFunds,
  type WalletChoice,
} from "./address-funds";
import type { PhraseCandidate, PhraseCandidates } from "./phrase-candidates";
import { deriveStandardSeedKey as defaultDeriveStandard, type DeriveStandardSeedKey } from "./standard-seed-key";
import {
  MAX_WALLET_NUMBER,
  accountNumberOf,
  heldWalletNumbers,
  lowestFreeWalletNumber,
  parseAccountInput,
} from "./standard-account";
import { useStandardAccount } from "./useStandardAccount";
import { StandardAccountField } from "./StandardAccountField";

export interface ConfirmWalletProps {
  runtime: RuntimePort;
  candidates: PhraseCandidates;
  /** The pick to return to when Back from the password step comes here again. */
  initialChoice?: WalletChoice;
  /** The Standard Seeds wallet number to return to, the same way. */
  initialWalletNumber?: number;
  onBack: () => void;
  onConfirm: (candidate: PhraseCandidate) => void;
  deriveStandard?: DeriveStandardSeedKey;
}

/**
 * One phrase gives two unrelated addresses, one per wallet standard.
 * Shows both with what each holds so the person picks the one with their
 * funds. The spec forbids guessing the standard from the phrase. Standard
 * Seeds also numbers its wallets, so its option can pick another account.
 */
export function ConfirmWallet({
  runtime,
  candidates,
  initialChoice,
  initialWalletNumber,
  onBack,
  onConfirm,
  deriveStandard = defaultDeriveStandard,
}: ConfirmWalletProps) {
  const t = useT();
  const locale = useLocale();
  const { classic, standard, words } = candidates;
  const [picked, setPicked] = useState<WalletChoice | null>(initialChoice ?? null);
  // `null` follows the default, which waits on the wallet list.
  const [openChoice, setOpenChoice] = useState<boolean | null>(
    initialWalletNumber === undefined ? null : initialWalletNumber !== 0,
  );
  const [typed, setTyped] = useState<string | null>(
    initialWalletNumber === undefined ? null : String(accountNumberOf(initialWalletNumber)),
  );

  const wallets = useWalletState(runtime).data?.wallets ?? [];
  const nameOf = (address: string) => wallets.find((wallet) => wallet.address === address)?.name ?? null;
  // Coming back for another account: start on the first one Gleam doesn't hold yet.
  const defaultWalletNumber = standard ? lowestFreeWalletNumber(heldWalletNumbers(wallets, standard.address)) : 0;
  const open = openChoice ?? defaultWalletNumber !== 0;
  const accountText = typed ?? String(accountNumberOf(defaultWalletNumber));
  const input = parseAccountInput(accountText);
  const walletNumber = open ? (input.kind === "valid" ? input.walletNumber : null) : 0;
  const account = useStandardAccount({ words, walletNumber, base: standard, derive: deriveStandard });
  const standardCandidate = account.status === "ready" ? account.candidate : null;

  const classicFunds = useAddressFunds(runtime, classic.address);
  // Account 1 says which standard the phrase was used with, so it alone drives the recommendation.
  const firstStandardFunds = useAddressFunds(runtime, standard?.address ?? null);
  const shownStandardFunds = useAddressFunds(runtime, standardCandidate?.address ?? null);

  const classicHeldAs = nameOf(classic.address);
  const standardHeldAs = standardCandidate ? nameOf(standardCandidate.address) : null;
  const recommended = isStandardSeedsRecommended(classicFunds.data, firstStandardFunds.data);
  const autoChoice: WalletChoice | null = !standard
    ? "classic"
    : classicHeldAs !== null || open
      ? "standard-seeds"
      : preselectedWallet(classicFunds.data, firstStandardFunds.data);
  const choice = picked ?? autoChoice;
  // A wallet Gleam already holds can't be imported again.
  const chosen = (() => {
    if (choice === "classic") return classicHeldAs === null ? classic : null;
    if (choice === "standard-seeds") return standardHeldAs === null ? standardCandidate : null;
    return null;
  })();

  const accountError = (() => {
    if (!open) return undefined;
    if (input.kind === "invalid") {
      return t("onboarding.accountRange", { max: accountNumberOf(MAX_WALLET_NUMBER).toLocaleString(locale) });
    }
    if (account.status === "no-key") return t("onboarding.accountNoKey", { n: accountText.trim() });
    if (account.status === "failed") return t("onboarding.phraseDeriveFailed");
    return undefined;
  })();

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("onboarding.importWallet")} onBack={onBack} />
      <StepForm
        onSubmit={(event) => {
          event.preventDefault();
          if (chosen) onConfirm(chosen);
        }}
      >
        <StepIntro
          title={t("onboarding.confirmWalletTitle")}
          body={standard ? t("onboarding.confirmWalletBody") : undefined}
        />
        <div role="radiogroup" aria-label={t("onboarding.confirmWalletTitle")} className="flex flex-col gap-2">
          <WalletOption
            label={t("onboarding.schemeClassic")}
            address={classic.address}
            funds={classicFunds.data}
            failed={classicFunds.isError}
            heldAs={classicHeldAs}
            disabled={classicHeldAs !== null}
            checked={choice === "classic"}
            recommended={false}
            onSelect={() => setPicked("classic")}
          />
          {standard ? (
            <WalletOption
              label={t("onboarding.schemeStandardSeeds")}
              address={standardCandidate?.address ?? null}
              deriving={account.status === "deriving"}
              funds={shownStandardFunds.data}
              failed={shownStandardFunds.isError}
              heldAs={standardHeldAs}
              checked={choice === "standard-seeds"}
              recommended={recommended && !open}
              onSelect={() => setPicked("standard-seeds")}
            >
              <StandardAccountField
                open={open}
                onOpenChange={(next) => {
                  setOpenChoice(next);
                  setTyped(null);
                  setPicked("standard-seeds");
                }}
                value={accountText}
                onChange={setTyped}
                onFocus={() => setPicked("standard-seeds")}
                error={accountError}
              />
            </WalletOption>
          ) : null}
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
  /** `null` while there is no wallet to show: deriving, or a number without a key. */
  address: string | null;
  deriving?: boolean;
  funds: AddressFunds | undefined;
  failed: boolean;
  /** The name of the wallet in Gleam with this address. */
  heldAs: string | null;
  disabled?: boolean;
  checked: boolean;
  recommended: boolean;
  onSelect: () => void;
  children?: ReactNode;
}

function WalletOption({ label, address, deriving = false, funds, failed, heldAs, disabled = false, checked, recommended, onSelect, children }: WalletOptionProps) {
  const t = useT();
  const { emphasisPick } = useAddressIdentity();
  const shown = address !== null || deriving;
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl p-4 has-[input[type=radio]:focus-visible]:ring-2 has-[input[type=radio]:focus-visible]:ring-foreground/30",
        checked && "bg-mist",
      )}
    >
      <label className={cn("flex gap-3", disabled ? "cursor-default" : "cursor-pointer")}>
        <input type="radio" name="wallet-scheme" className="sr-only" checked={checked} disabled={disabled} onChange={onSelect} />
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
            {address !== null ? (
              <MemorableAddress address={address} emphasisPick={emphasisPick} />
            ) : deriving ? (
              <FigurePlaceholder>{"0".repeat(43)}</FigurePlaceholder>
            ) : null}
          </div>
          {heldAs !== null ? (
            <p className="text-label leading-relaxed text-muted">{t("errors.addressInGleam", { name: heldAs })}</p>
          ) : shown ? (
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
          ) : null}
        </div>
      </label>
      {children ? <div className="pl-8">{children}</div> : null}
    </div>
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
