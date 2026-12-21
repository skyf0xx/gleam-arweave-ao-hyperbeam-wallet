import type { ReactNode } from "react";
import { AO_TOKEN, type AirgapSignReview, type DeviceSigningSummary, type Tag } from "@gleam/core";
import { AO_TOKEN_DENOMINATION } from "@gleam/core/src/ao/balance.ts";
import { otherTags, type TransferTagReader } from "@gleam/core/src/ao/other-tags.ts";
import { MemorableAddress } from "@gleam/ui/src/components/wallet/index.ts";
import { useAddressIdentity } from "../../../address-identity";
import { LoadSignedDataProvider, SignedDataText } from "../../../approval/SignedDataText";
import { UntrustedText } from "../../../approval/UntrustedText";
import { useLocale, useT } from "../../../i18n";
import { FieldLabel } from "../../../transfer-review/FieldLabel";
import { TagTiers } from "../../../transfer-review/TagTiers";
import { localizeAmount } from "../../main-screen/src/formatTokenAmount";
import { formatAtomicAsDisplay, formatWinstonAsAr } from "../../main-screen/src/formatWinston";

const AR_DENOMINATION = 12;

type Send = Extract<DeviceSigningSummary, { kind: "aoTransfer" | "l1TokenTransfer" }>;

/** The `Action` tag the item carries, matched the same way the transfer readers match it. `null` if there isn't exactly one. */
function actionOf(tags: readonly Tag[]): string | null {
  const actions = tags.filter((tag) => tag.name.toLowerCase() === "action");
  return actions.length === 1 ? actions[0]!.value : null;
}

/**
 * The request as the phone is about to sign it. Every line comes from
 * the payload's own bytes. Nothing the browser said about it is shown.
 * Only AO's amount is scaled, since its decimals are known offline. Any
 * other token shows raw units.
 */
export function AirgapReview({ review, walletName }: { review: AirgapSignReview; walletName: string }) {
  const t = useT();
  const { summary, tags } = review;
  const from = <Row label={t("airgap.from")} value={walletName} />;

  if (summary.kind === "aoTransfer" || summary.kind === "l1TokenTransfer") {
    return (
      <SendLayout amount={<TokenAmount summary={summary} />}>
        {from}
        <AddressRow label={t("airgap.to")} address={summary.recipient} />
        <ActionRow tags={tags} />
        <AddressRow label={t("airgap.process")} address={summary.process} />
        {summary.kind === "l1TokenTransfer" ? <Row label={t("approval.fee")} value={<Ar winston={summary.fee} />} /> : null}
        {summary.kind === "aoTransfer" && !isPlaceholderData(review, summary.dataSize) ? (
          <DataRow review={review} size={summary.dataSize} showEmpty={false} />
        ) : null}
        <OtherTags tags={tags} reader={summary.kind === "aoTransfer" ? "ao" : "l1"} />
      </SendLayout>
    );
  }

  if (summary.kind === "transaction" && summary.recipient !== null && !summary.unreadableTokenTransfer) {
    return (
      <SendLayout amount={<Ar winston={summary.quantity} />}>
        {from}
        <AddressRow label={t("airgap.to")} address={summary.recipient} />
        <ActionRow tags={tags} />
        <Row label={t("approval.fee")} value={<Ar winston={summary.fee} />} />
        <DataRow review={review} size={summary.dataSize} showEmpty={false} />
        <OtherTags tags={tags} reader="plain" />
      </SendLayout>
    );
  }

  if (summary.kind === "message") {
    return (
      <div className="flex flex-col">
        {from}
        <div className="flex flex-col gap-1.5 py-3">
          <FieldLabel>{t("approval.message")}</FieldLabel>
          <MessageText text={summary.text ?? review.messageHex ?? ""} size={summary.size} full={review.messageFull} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col">
        {from}
        {summary.kind === "nameTarget" ? (
          <>
            <AddressRow label={t("collectibles.name")} address={summary.carrier} />
            <AddressRow label={t("collectibles.pointsTo")} address={summary.target} />
          </>
        ) : null}
        {summary.kind === "collectibleTransfer" ? <AddressRow label={t("airgap.to")} address={summary.recipient} /> : null}
        {summary.kind === "transaction" && summary.recipient !== null ? (
          <Row label={t("approval.amount")} value={<Ar winston={summary.quantity} />} />
        ) : null}
        {"fee" in summary ? <Row label={t("approval.fee")} value={<Ar winston={summary.fee} />} /> : null}
        {summary.kind === "dataItem" || summary.kind === "transaction" ? <DataRow review={review} size={summary.dataSize} showEmpty /> : null}
      </div>
      {"unreadableTokenTransfer" in summary && summary.unreadableTokenTransfer ? (
        <p role="alert" className="text-caption leading-snug text-warning">
          {t("transferReview.unreadableTokenTransfer")}
        </p>
      ) : null}
      <TagTiers tags={tags} target={targetOf(summary)} walletAddress={null} />
    </div>
  );
}

function targetOf(summary: DeviceSigningSummary): string | null {
  if (summary.kind === "dataItem") return summary.target;
  if (summary.kind === "transaction") return summary.recipient;
  if (summary.kind === "collectibleTransfer") return summary.asset;
  return null;
}

function SendLayout({ amount, children }: { amount: ReactNode; children: ReactNode }) {
  const t = useT();
  return (
    <div className="flex flex-col">
      <p className="text-label text-muted">{t("airgap.send")}</p>
      <p className="break-all pb-4 text-display-sm font-semibold tabular-nums text-foreground">{amount}</p>
      {children}
    </div>
  );
}

function TokenAmount({ summary }: { summary: Send }) {
  const t = useT();
  const locale = useLocale();
  if (summary.process !== AO_TOKEN.processId) return <>{t("approval.amountSmallestUnits", { quantity: summary.quantity })}</>;
  const amount = formatAtomicAsDisplay(summary.quantity, AO_TOKEN_DENOMINATION, AO_TOKEN_DENOMINATION);
  return <>{`${localizeAmount(amount, locale)} ${AO_TOKEN.ticker}`}</>;
}

function Ar({ winston }: { winston: string }) {
  const locale = useLocale();
  return <>{`${localizeAmount(formatWinstonAsAr(winston, AR_DENOMINATION), locale)} AR`}</>;
}

function ActionRow({ tags }: { tags: readonly Tag[] }) {
  const t = useT();
  const action = actionOf(tags);
  return action === null ? null : <Row label={t("airgap.action")} value={<UntrustedText text={action} />} />;
}

/** Every tag the headline didn't show, listed below it, so nothing the item says stays hidden. */
function OtherTags({ tags, reader }: { tags: readonly Tag[]; reader: TransferTagReader }) {
  const t = useT();
  // A single Action has its own row above; two or more are listed here.
  const actionShown = actionOf(tags) !== null;
  const rest = otherTags(tags, reader).filter((tag) => !(actionShown && tag.name.toLowerCase() === "action"));
  if (rest.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5 pt-4">
      <FieldLabel>{t("transferReview.otherTags", { count: rest.length })}</FieldLabel>
      {rest.map((tag, index) => (
        <Row key={index} label={<UntrustedText text={tag.name} />} value={<UntrustedText text={tag.value} />} mono />
      ))}
    </div>
  );
}

/** Gleam's own AO transfers carry one space as their data. There's nothing to read, so this skips the data row. */
function isPlaceholderData(review: AirgapSignReview, size: number): boolean {
  return size === 1 && review.dataPreview === " ";
}

/** The data the payload signs, shown in full like a message. Shows just its size when there's no preview. */
function DataRow({ review, size, showEmpty }: { review: AirgapSignReview; size: string | number; showEmpty: boolean }) {
  const t = useT();
  if (review.dataPreview === undefined) {
    return showEmpty || String(size) !== "0" ? <Row label={t("approval.data")} value={t("approval.bytes", { size: String(size) })} /> : null;
  }
  return (
    <div className="flex flex-col gap-1.5 border-b border-line py-3">
      <FieldLabel>{t("approval.data")}</FieldLabel>
      <MessageText text={review.dataPreview} size={Number(size)} full={review.dataFull} />
    </div>
  );
}

function Row({ label, value, mono = false }: { label: ReactNode; value: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-3 text-body">
      <span className="flex-shrink-0 break-words text-muted">{label}</span>
      <span className={`min-w-0 break-all text-right font-semibold text-foreground ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}

/** The whole address, chunked for reading. A signer is where a look-alike address has to be caught. */
function AddressRow({ label, address }: { label: string; address: string }) {
  const { emphasisPick } = useAddressIdentity();
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-3 text-body">
      <span className="flex-shrink-0 text-muted">{label}</span>
      <MemorableAddress address={address} emphasisPick={emphasisPick} className="min-w-0 justify-end text-right" />
    </div>
  );
}

/**
 * The phone is the only review on the offline device, so a cut message
 * offers the rest with a "Show all" button. While cut, the start doesn't
 * scroll. Once open, the whole message scrolls. An uncut message always
 * scrolls, so nothing stays hidden without the button.
 */
function MessageText({ text, size, full }: { text: string; size: number; full: string | undefined }) {
  const t = useT();
  const box = "whitespace-pre-wrap break-all rounded-lg bg-mist p-3 font-mono text-caption text-foreground";
  if (full === undefined) {
    return (
      <>
        <div className={`${box} max-h-60 overflow-y-auto`}>
          <UntrustedText text={text} />
        </div>
        <span className="text-caption text-muted">{t("approval.bytes", { size: String(size) })}</span>
      </>
    );
  }
  return (
    <LoadSignedDataProvider value={async () => full}>
      <SignedDataText
        text={text}
        size={size}
        truncated
        boxClassName={box}
        collapsedClassName="max-h-60 overflow-hidden"
        openClassName="max-h-[60dvh] overflow-y-auto"
      />
    </LoadSignedDataProvider>
  );
}
