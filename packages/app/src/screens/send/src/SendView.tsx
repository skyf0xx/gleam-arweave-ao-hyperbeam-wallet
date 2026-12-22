import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isHardwareWalletMethod, type RuntimePort, type TokenBalance, type TransferFeeQuote, type WalletSummary } from "@gleam/core";
import { ContactsView } from "../../contacts/index.tsx";
import { useAddressIdentity } from "../../../address-identity";
import { useLocale, useT } from "../../../i18n";
import { useDisplaySettings } from "../../../display-settings";
import { DEFAULT_AO_TOKEN } from "@gleam/ui";
import { localizeAmount } from "../../main-screen/src/formatTokenAmount";
import { AR_DENOMINATION, formatWinstonAsAr, parseDisplayToAtomic } from "../../main-screen/src/formatWinston";
import { useOrderbookPrices, useTokenPrices } from "../../main-screen/src/useTokenPrices";
import { useActivity } from "../../activity";
import { useArFee } from "../../activity";
import { useBalances } from "../../activity";
import { useSubmitTransfer } from "../../activity";
import { validateSendAmount, walletQueryKeys } from "../../activity";
import { amountSchema, firstIssueMessage, recipientSchema } from "./sendFormSchema";
import { useLookalikeOf } from "./useLookalikeOf";
import { fetchSendFeeQuote, useRecipientAssessment, useSendFeeQuote } from "./useSendQuotes";
import { readRowVisibility } from "../../../token-visibility";
import { errorText } from "../../../i18n/errors";
import { useKnownAddresses } from "./useKnownAddresses";
import { ComposeStep } from "./ComposeStep";
import { namedSuggestions } from "./namedAddresses";
import { ReviewStep } from "./ReviewStep";
import { SavedAddressesStep } from "./SavedAddressesStep";
import { INITIAL_STEP, type Step } from "./sendStep";
import { formatAmount, priceFor, tickerFor } from "./sendTokenFormat";
import { SuccessStep } from "./SuccessStep";
import { TokenPickerStep } from "./TokenPickerStep";

export interface SendViewProps {
  runtime: RuntimePort;
  wallet: WalletSummary;
  token: TokenBalance | null;
  recipient?: string;
  onBack: () => void;
  onDone: () => void;
}

function isFullAddress(value: string): boolean {
  return recipientSchema.safeParse(value).success;
}

export function SendView({ runtime, wallet, token, recipient, onBack, onDone }: SendViewProps) {
  const t = useT();
  const locale = useLocale();
  const [step, setStep] = useState<Step>(() => ({ ...INITIAL_STEP, recipient: recipient ?? "" }));
  const [savedComposeStep, setSavedComposeStep] = useState<Extract<Step, { kind: "compose" }> | null>(null);
  const [selectedToken, setSelectedToken] = useState<TokenBalance | null>(token);
  const [showInfo, setShowInfo] = useState(false);
  const balancesQuery = useBalances(runtime, wallet.address);
  const arFeeQuery = useArFee(runtime);
  const displaySettings = useDisplaySettings(runtime).settings;
  const currency = displaySettings?.currency;
  const tokenLogos = displaySettings?.tokenLogos ?? true;
  const tokenPricesQuery = useTokenPrices(runtime, currency);
  const orderbookPricesQuery = useOrderbookPrices(
    runtime,
    currency,
    selectedToken !== null &&
      selectedToken.processId !== DEFAULT_AO_TOKEN.processId &&
      selectedToken.source !== "discovered" &&
      selectedToken.available !== false
      ? [selectedToken.processId]
      : [],
  );
  const submitTransferMutation = useSubmitTransfer(runtime, wallet.address);
  const known = useKnownAddresses(runtime, wallet.id);
  const { contacts, otherWallets, contactFor, ownWalletFor, knownNameFor, saveContactMutation } = known;
  const activityQuery = useActivity(runtime, wallet.address);
  const { emphasisPick } = useAddressIdentity();
  const queryClient = useQueryClient();
  const tokenId = selectedToken === null ? null : selectedToken.processId;
  const quotedRecipient =
    step.kind === "compose" ? recipientSchema.safeParse(step.recipient).data : step.kind === "review" ? step.recipient : undefined;
  const feeQuoteQuery = useSendFeeQuote(runtime, wallet.id, step.kind === "compose" ? quotedRecipient : undefined, tokenId);
  const assessmentQuery = useRecipientAssessment(runtime, wallet.id, quotedRecipient);
  const lookalikeOf = useLookalikeOf(
    runtime,
    wallet,
    step.kind === "compose" ? step.recipient : "",
    contacts,
    otherWallets,
  );

  if (step.kind === "compose") {
    const handleContinue = async () => {
      const recipientResult = recipientSchema.safeParse(step.recipient);
      if (!recipientResult.success) {
        setStep({
          ...step,
          recipientError: firstIssueMessage(recipientResult.error, t("send.invalidAddress")),
          amountError: undefined,
        });
        return;
      }
      const recipient = recipientResult.data;

      const denomination = selectedToken === null ? 12 : selectedToken.denomination;
      const amountResult = amountSchema(denomination).safeParse(step.amountDisplay);
      if (!amountResult.success) {
        setStep({
          ...step,
          recipientError: undefined,
          amountError: firstIssueMessage(amountResult.error, t("send.invalidAmount")),
        });
        return;
      }
      const amountAtomic =
        selectedToken === null
          ? parseDisplayToAtomic(amountResult.data, AR_DENOMINATION)
          : parseDisplayToAtomic(amountResult.data, selectedToken.denomination);
      if (amountAtomic === null) {
        setStep({ ...step, recipientError: undefined, amountError: t("send.invalidAmount") });
        return;
      }

      const balanceError = validateSendAmount(amountAtomic, selectedToken, balancesQuery.data, arFeeQuery.data);
      if (balanceError !== null) {
        setStep({ ...step, recipientError: undefined, amountError: balanceError });
        return;
      }

      setStep({ ...step, submitting: true, recipientError: undefined, amountError: undefined });
      try {
        const [estimate, decimals] = await Promise.all([
          fetchSendFeeQuote(queryClient, runtime, wallet.id, recipient, tokenId),
          selectedToken === null
            ? null
            : runtime.send<{ processId: string }, number | null>({
                type: "reviewTokenDecimals",
                payload: { processId: selectedToken.processId },
              }),
        ]);
        // A read that can't confirm decimals keeps the scale the amount was
        // typed at: taking it as 0 would re-read the typed amount and sign
        // far less than shown.
        if (selectedToken !== null && decimals !== null && decimals !== selectedToken.denomination) {
          setSelectedToken({ ...selectedToken, denomination: decimals });
          void queryClient.invalidateQueries({ queryKey: walletQueryKeys.balances(wallet.address) });
          setStep({ ...step, submitting: false, recipientError: undefined, amountError: t("send.decimalsChanged") });
          return;
        }

        const feeIsNewAddress =
          estimate.fee !== null && arFeeQuery.data !== undefined && BigInt(estimate.fee) > BigInt(arFeeQuery.data);
        const finalBalanceError = validateSendAmount(
          amountAtomic,
          selectedToken,
          balancesQuery.data,
          estimate.fee ?? undefined,
          feeIsNewAddress,
        );
        if (finalBalanceError !== null) {
          setStep({ ...step, submitting: false, recipientError: undefined, amountError: finalBalanceError });
          return;
        }

        setStep({
          kind: "review",
          recipient,
          amountAtomic,
          amountDisplay: step.amountDisplay,
          estimate,
          submitting: false,
        });
      } catch (error) {
        setStep({
          ...step,
          submitting: false,
          amountError: errorText(error),
        });
      }
    };

    return (
      <ComposeStep
        runtime={runtime}
        wallet={wallet}
        token={selectedToken}
        balancesQuery={balancesQuery}
        arFeeAtomic={arFeeQuery.data}
        feeQuote={feeQuoteQuery}
        arPrice={priceFor(tokenPricesQuery.data, null)}
        price={priceFor(tokenPricesQuery.data, selectedToken)}
        currency={currency}
        tokenLogos={tokenLogos}
        step={step}
        showInfo={showInfo}
        onShowInfo={setShowInfo}
        knownName={knownNameFor(recipientSchema.safeParse(step.recipient).data ?? "")}
        emphasisPick={emphasisPick}
        lookalikeOf={lookalikeOf}
        suggestions={namedSuggestions(contacts, otherWallets, activityQuery.data)}
        onBack={onBack}
        onChange={(patch) =>
          setStep({
            ...step,
            ...patch,
            recipientError: "recipient" in patch ? undefined : step.recipientError,
            amountError: "amountDisplay" in patch ? undefined : step.amountError,
            showSaveAddress: "recipient" in patch ? false : step.showSaveAddress,
            saveAddressName: "recipient" in patch ? "" : step.saveAddressName,
          })
        }
        onBlurRecipient={() => {
          if (step.recipient.trim().length === 0) return;
          const result = recipientSchema.safeParse(step.recipient);
          setStep({
            ...step,
            recipientError: result.success
              ? undefined
              : firstIssueMessage(result.error, t("send.invalidAddress")),
          });
        }}
        hideSaveOption={
          isFullAddress(step.recipient) &&
          (contactFor(recipientSchema.safeParse(step.recipient).data ?? "") !== undefined ||
            ownWalletFor(recipientSchema.safeParse(step.recipient).data ?? "") !== undefined)
        }
        onToggleSaveAddress={() => setStep({ ...step, showSaveAddress: !step.showSaveAddress, saveAddressName: "" })}
        onChangeSaveAddressName={(saveAddressName) => setStep({ ...step, saveAddressName })}
        onConfirmSaveAddress={() => {
          const recipient = recipientSchema.safeParse(step.recipient).data;
          const name = step.saveAddressName.trim();
          if (!recipient || name.length === 0) return;
          saveContactMutation.mutate(
            { address: recipient, name },
            { onSuccess: () => setStep({ ...step, showSaveAddress: false, saveAddressName: "" }) },
          );
        }}
        savingAddress={saveContactMutation.isPending}
        onBlurAmount={() => {
          if (step.amountDisplay.trim().length === 0) return;
          const denomination = selectedToken === null ? 12 : selectedToken.denomination;
          const result = amountSchema(denomination).safeParse(step.amountDisplay);
          setStep({
            ...step,
            amountError: result.success ? undefined : firstIssueMessage(result.error, t("send.invalidAmount")),
          });
        }}
        onContinue={() => void handleContinue()}
        onOpenTokenPicker={() => {
          setSavedComposeStep(step);
          setStep({ kind: "token-picker" });
        }}
        onOpenSavedAddresses={() => {
          setSavedComposeStep(step);
          setStep({ kind: "saved-addresses" });
        }}
      />
    );
  }

  if (step.kind === "token-picker") {
    return (
      <TokenPickerStep
        walletAddress={wallet.address}
        balancesQuery={balancesQuery}
        tokenLogos={tokenLogos}
        selectedToken={selectedToken}
        onSelect={(nextToken) => {
          setSelectedToken(nextToken);
          const changed = (nextToken?.processId ?? null) !== (selectedToken?.processId ?? null);
          setStep(
            savedComposeStep && changed
              ? { ...savedComposeStep, amountDisplay: "", amountError: undefined }
              : savedComposeStep || INITIAL_STEP,
          );
          setSavedComposeStep(null);
        }}
        onBack={() => {
          setStep(savedComposeStep || INITIAL_STEP);
          setSavedComposeStep(null);
        }}
      />
    );
  }

  if (step.kind === "saved-addresses") {
    return (
      <SavedAddressesStep
        runtime={runtime}
        wallet={wallet}
        {...known.listProps}
        onSelect={(recipient) => {
          setStep({
            ...(savedComposeStep ?? INITIAL_STEP),
            recipient,
            recipientError: undefined,
            showSaveAddress: false,
            saveAddressName: "",
          });
          setSavedComposeStep(null);
        }}
        onEditContacts={() => setStep({ kind: "edit-contacts" })}
        onBack={() => {
          setStep(savedComposeStep ?? INITIAL_STEP);
          setSavedComposeStep(null);
        }}
      />
    );
  }

  if (step.kind === "edit-contacts") {
    return <ContactsView runtime={runtime} onBack={() => setStep({ kind: "saved-addresses" })} />;
  }

  const requote = async (recipient: string): Promise<TransferFeeQuote | null> => {
    try {
      await queryClient.invalidateQueries({ queryKey: ["sendFeeQuote", wallet.id, recipient, tokenId] });
      return await fetchSendFeeQuote(queryClient, runtime, wallet.id, recipient, tokenId);
    } catch {
      return null;
    }
  };

  if (step.kind === "review") {
    const handleSign = async () => {
      setStep({ ...step, submitting: true, error: undefined });
      try {
        const result = await submitTransferMutation.mutateAsync({
          walletId: wallet.id,
          recipient: step.recipient,
          token: selectedToken === null ? null : selectedToken.processId,
          amount: step.amountAtomic,
          fee: step.estimate.fee,
        });
        setStep({ kind: "success", txId: result.txId, recipient: step.recipient, amountAtomic: step.amountAtomic });
      } catch (error) {
        console.error("submitTransfer failed:", error);
        const failed = errorText(error);
        // Re-quote: a fee the network has since outgrown fails every retry.
        // If it moved, show the new one and wait for another tap — it is
        // never signed unseen.
        const estimate = step.estimate.fee === null ? null : await requote(step.recipient);
        if (estimate === null || estimate.fee === null || estimate.fee === step.estimate.fee) {
          setStep({ ...step, submitting: false, error: failed });
          return;
        }
        const balanceError = validateSendAmount(step.amountAtomic, selectedToken, balancesQuery.data, estimate.fee);
        setStep({
          ...step,
          estimate,
          submitting: false,
          error: balanceError ?? t("send.feeChanged", { fee: `${localizeAmount(formatWinstonAsAr(estimate.fee, 12), locale)} AR` }),
        });
      }
    };

    return (
      <ReviewStep
        token={selectedToken}
        wallet={wallet}
        context={{
          address: wallet.address,
          balances: balancesQuery.data,
          prices: [...(tokenPricesQuery.data ?? []), ...(orderbookPricesQuery.data ?? [])],
          currency,
          tokenLogos,
          balancesHidden: displaySettings?.balancesHidden ?? false,
          visibility: readRowVisibility(wallet.address),
        }}
        step={step}
        assessment={assessmentQuery.data}
        checkingRecipient={assessmentQuery.isPending}
        contact={contactFor(step.recipient)}
        ownWallet={ownWalletFor(step.recipient)}
        signsOnDevice={isHardwareWalletMethod(wallet.method)}
        onBack={() => setStep({ ...INITIAL_STEP, recipient: step.recipient, amountDisplay: step.amountDisplay })}
        onCancel={onBack}
        onSign={() => void handleSign()}
      />
    );
  }

  return (
    <SuccessStep
      summary={t("send.summary", { amount: `${formatAmount(step.amountAtomic, selectedToken, locale)} ${tickerFor(selectedToken)}`, recipient: step.recipient })}
      txId={step.txId}
      onDone={onDone}
      {...known.successSaveProps(step.recipient)}
    />
  );
}
