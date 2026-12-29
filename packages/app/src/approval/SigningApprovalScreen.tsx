import { useState } from "react";
import { WALLET_APPROVAL_ORIGIN, type RecipientAssessment, type SigningApprovalPreview } from "@gleam/core";
import { RiskNotice } from "@gleam/ui/src/primitives/risk-notice.tsx";
import { useLocale, useT, type MessageKey, type TFunction } from "../i18n";
import { localizeAmount } from "../screens/main-screen/src/formatTokenAmount";
import { formatWinstonAsAr } from "../screens/main-screen/src/formatWinston";
import { errorText } from "../i18n/errors";
import { SignedDataText } from "./SignedDataText";
import { DataItemCard } from "../transfer-review/DataItemCard";
import { DataSize } from "../transfer-review/DataSize";
import { TagTiers } from "../transfer-review/TagTiers";
import { RequestHeader } from "../transfer-review/RequestHeader";
import { ArmingLabel } from "./ArmingLabel";
import { NameTargetReview, ReviewButtons, TransferReview } from "../transfer-review/TransferReview";
import { requestTypeText, transferRequestFromPreview, type TransferContext } from "../transfer-review/model";
import { CopyButton } from "@gleam/ui/src/primitives/copy-button.tsx";
import { useCopy } from "@gleam/ui/src/primitives/use-copy.ts";
import { Field, FieldLabel } from "../transfer-review/FieldLabel";
import { ApprovalActions } from "./ApprovalActions";

/**
 * The highest-stakes screen in the product. A request that moves value
 * shows `TransferReview`, the one layout every send shares; any other
 * signing request shows its decoded data, tags and the SHA-256 hash of
 * the exact signing payload with its own copy affordance, under the same
 * header. Never uses the beam as anything but the small identity mark,
 * and never uses humor here: maximum clarity, zero cleverness.
 */
export interface SigningApprovalScreenProps {
  origin: string;
  /** The site's icon from its grant, if any. */
  siteIcon?: string | null;
  preview: SigningApprovalPreview;
  /** Recipient checks for a transfer; omitted or null means the lookup failed, and the warning still shows. */
  assessment?: RecipientAssessment | null;
  /** The signing wallet, shown as From. */
  from?: { name: string | null; address: string } | null;
  /** Balances, prices and display settings for the fiat line and the balance after. */
  context?: TransferContext;
  onReject: () => void;
  /** Rejects (surfacing its message inline) if signing fails — e.g. the wallet's unlocked session has since expired. */
  onSign: () => Promise<void>;
}

const DATA_BOX = "overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-mist p-3 font-mono text-caption leading-relaxed text-foreground";

const REQUEST_KIND_COPY: Record<SigningApprovalPreview["kind"], MessageKey> = {
  sign: "approval.actionSignAndSend",
  dispatch: "approval.actionSignAndSend",
  signDataItem: "approval.actionSignMessage",
  batchSignDataItem: "approval.actionSignMessages",
  encrypt: "approval.actionEncryptData",
  decrypt: "approval.actionDecryptData",
  transferAoTokens: "approval.actionSend",
  signMessage: "approval.actionSignMessage",
  transfer: "approval.actionSend",
  pointsProof: "approval.actionProveOwnership",
  setNameTarget: "collectibles.changeTarget",
};

function actionCopy(preview: SigningApprovalPreview, t: TFunction): string {
  if (preview.kind === "batchSignDataItem" && preview.items) {
    return t("approval.actionSignMessagesCount", { count: preview.items.length });
  }
  return t(REQUEST_KIND_COPY[preview.kind]);
}

function formatFee(fee: string, locale: string): string {
  return `${localizeAmount(formatWinstonAsAr(fee, 12), locale)} AR`;
}

export function SigningApprovalScreen({
  origin,
  siteIcon,
  preview,
  assessment,
  from = null,
  context = {},
  onReject,
  onSign,
}: SigningApprovalScreenProps) {
  const t = useT();
  const locale = useLocale();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const transfer = transferRequestFromPreview(preview);
  const unreadable = preview.items?.some((item) => item.unreadableTokenTransfer === true) ?? false;

  const handleSign = async () => {
    setSubmitting(true);
    setError(undefined);
    try {
      await onSign();
    } catch (submitError) {
      setError(errorText(submitError));
      setSubmitting(false);
    }
  };

  const errorLine = error ? (
    <div role="alert" className="text-caption leading-snug text-warning">
      {error}
    </div>
  ) : null;

  if (preview.nameTarget) {
    const own = origin === WALLET_APPROVAL_ORIGIN;
    return (
      <NameTargetReview
        header={<RequestHeader origin={origin} icon={siteIcon} requestType={t("collectibles.changeTarget")} />}
        carrier={preview.nameTarget.carrier}
        label={preview.nameTarget.label}
        target={preview.nameTarget.target}
        fee={preview.fee}
        from={from}
        context={context}
        footer={
          <ReviewButtons
            secondaryLabel={own ? t("transferReview.cancel") : t("transferReview.reject")}
            onSecondary={onReject}
            primaryLabel={submitting ? t("approval.signing") : t("transferReview.sign")}
            onPrimary={() => void handleSign()}
            warned={false}
            busy={submitting}
          />
        }
      >
        {errorLine}
      </NameTargetReview>
    );
  }

  if (transfer) {
    const own = origin === WALLET_APPROVAL_ORIGIN;
    const signLabel = transfer.itemCount > 1 ? t("transferReview.signCount", { count: transfer.itemCount }) : t("transferReview.sign");
    return (
      <TransferReview
        header={<RequestHeader origin={origin} icon={siteIcon} requestType={requestTypeText(origin, transfer, t)} />}
        request={transfer}
        from={from}
        context={context}
        risk={assessment ?? { firstTime: false, lookalikeOf: null, unchecked: true }}
        footer={(warned) => (
          <ReviewButtons
            secondaryLabel={own ? t("transferReview.cancel") : t("transferReview.reject")}
            onSecondary={onReject}
            primaryLabel={submitting ? t("approval.signing") : own ? t("transferReview.send") : signLabel}
            onPrimary={() => void handleSign()}
            warned={warned}
            busy={submitting}
          />
        )}
      >
        {errorLine}
      </TransferReview>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <RequestHeader origin={origin} icon={siteIcon} requestType={actionCopy(preview, t)} />

      <div className="flex flex-1 flex-col gap-4 px-6 pb-6 pt-6 phone:px-5">
        {preview.kind === "pointsProof" ? (
          <p className="text-label leading-relaxed text-muted">{t("approval.pointsProofIntro")}</p>
        ) : null}

        {preview.fee !== null ? (
          <div className="flex items-center justify-between gap-4 text-label">
            <span className="text-muted">{t("approval.networkFee")}</span>
            <span className="text-right font-semibold tabular-nums text-foreground">{formatFee(preview.fee, locale)}</span>
          </div>
        ) : null}

        {unreadable ? <RiskNotice>{t("transferReview.unreadableTokenTransfer")}</RiskNotice> : null}

        {preview.items ? (
          <div className="flex flex-col gap-8">
            {preview.items.length > 1 ? (
              <FieldLabel className="-mb-4">
                {t("approval.manyItemsToSign", { count: preview.items.length })}
              </FieldLabel>
            ) : null}
            {preview.items.map((item, index) => (
              <DataItemCard
                key={index}
                index={index}
                item={item}
                numbered={preview.items !== null && preview.items.length > 1}
                walletAddress={from?.address ?? null}
              />
            ))}
          </div>
        ) : (
          <>
            <TagTiers tags={preview.tags} target={preview.recipient} walletAddress={from?.address ?? null} />

            {preview.decodedData !== null && preview.decodedData !== "" ? (
              <Field label={t("approval.decodedData")}>
                <SignedDataText
                  text={preview.decodedData}
                  size={preview.dataSize}
                  truncated={preview.dataTruncated}
                  boxClassName={DATA_BOX}
                  collapsedClassName="max-h-24"
                />
              </Field>
            ) : preview.decodedData === null && (preview.dataSize ?? 0) > 0 ? (
              <Field label={t("approval.data")}>
                <DataSize size={preview.dataSize ?? 0} tooLarge={preview.dataTooLarge} />
              </Field>
            ) : null}

            {preview.payloadHash !== null ? (
              <AddrBlock
                label={t("approval.signingPayloadHash")}
                copyLabel={t("approval.copySigningPayloadHash")}
                value={preview.payloadHash}
              />
            ) : null}
          </>
        )}

        {errorLine}

        <ApprovalActions
          onReject={onReject}
          confirmVariant={unreadable ? "destructive" : "primary"}
          submitting={submitting}
          onConfirm={() => void handleSign()}
          confirmLabel={submitting ? t("approval.signing") : <ArmingLabel>{actionCopy(preview, t)}</ArmingLabel>}
        />
      </div>
    </div>
  );
}

function AddrBlock({ label, copyLabel, value }: { label: string; copyLabel: string; value: string }) {
  const { copied, copy } = useCopy(value);
  return (
    <Field label={label}>
      <div className="flex items-start gap-2 rounded-md border border-line bg-background p-3">
        <span className="flex-1 break-all font-mono text-caption leading-relaxed text-foreground">{value}</span>
        <CopyButton
          copied={copied}
          onCopy={copy}
          label={copyLabel}
          title={copyLabel}
          className="flex h-[26px] w-[26px] flex-shrink-0 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-muted"
        />
      </div>
    </Field>
  );
}

