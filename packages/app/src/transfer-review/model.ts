import {
  WALLET_APPROVAL_ORIGIN,
  type CollectibleRef,
  type DeviceSigningSummary,
  type DisplayCurrency,
  type SigningApprovalPreview,
  type Tag,
  type TokenBalance,
  type TokenPrice,
} from "@gleam/core";
import { otherTags } from "@gleam/core/src/ao/other-tags.ts";
import { COLLECTIBLE_TRANSFER_QUANTITY } from "@gleam/core/src/ao/collectible-transfer.ts";
import { DEFAULT_AO_TOKEN, DEFAULT_AR_TOKEN } from "@gleam/ui";
import { currencyStep, formatCurrencyValue, HIDDEN_AMOUNT } from "@gleam/ui/src/format/currency.ts";
import { truncateAddress } from "@gleam/ui/src/format/truncate-address.ts";
import type { WalletBalances } from "../screens/activity";
import { formatTokenAmount, localizeAmount } from "../screens/main-screen/src/formatTokenAmount";
import { displayTicker, formatAtomicAsDisplay, formatWinstonAsAr } from "../screens/main-screen/src/formatWinston";
import { shownTokenLogo, type RowVisibility } from "../token-visibility";
import type { TFunction } from "../i18n";
import { escapeHiddenCharacters } from "../approval/UntrustedText";

const AR_DENOMINATION = 12;

// Amounts are atomic strings: Winston for AR, the token's smallest unit otherwise.
export interface TransferLine {
  token: string | null;
  ticker: string | null;
  denomination: number | null;
  amount: string;
  recipient: string;
  collectible?: CollectibleRef | null;
  /**
   * How many signed tags the headline's reader did not consume
   * (`core/ao/other-tags.ts`). Shown beside the amount, never only under
   * Details. This way an unmodeled tag is seen before approving.
   */
  otherTags?: number;
  impersonating?: true;
}

export interface SignedPart {
  tags: Tag[];
  decodedData: string | null;
  dataSize?: number;
  dataTruncated?: true;
  dataTooLarge?: true;
  dataIndex?: number;
  payloadHash: string | null;
}

export interface OtherItem extends SignedPart {
  target: string | null;
  unreadableTokenTransfer?: boolean;
}

export interface TransferRequest {
  transfers: Array<TransferLine & { part: SignedPart; index: number }>;
  others: Array<OtherItem & { index: number }>;
  fee: string | null;
  method?: string | null;
  itemCount: number;
  unreadableTokenTransfer?: boolean;
  unreadableNameTarget?: boolean;
}

export interface RecipientRisk {
  firstTime: boolean;
  lookalikeOf: string | null;
  /**
   * The recipient `lookalikeOf` was flagged for, when the send pays
   * several. The warning compares the known address against this one,
   * not against the first recipient.
   */
  lookalikeRecipient?: string | null;
  unchecked?: boolean;
}

export interface TransferContext {
  address?: string;
  balances?: WalletBalances;
  prices?: TokenPrice[];
  currency?: DisplayCurrency;
  tokenLogos?: boolean;
  balancesHidden?: boolean;
  visibility?: RowVisibility;
}

function line(
  token: string | null,
  ticker: string | null,
  denomination: number | null,
  amount: string,
  recipient: string,
  collectible?: CollectibleRef | null,
): TransferLine {
  return token === null
    ? { token: null, ticker: "AR", denomination: AR_DENOMINATION, amount, recipient, collectible }
    : { token, ticker, denomination, amount, recipient, collectible };
}

// Returns null when the request moves nothing and keeps the generic screen.
export function transferRequestFromPreview(preview: SigningApprovalPreview): TransferRequest | null {
  const items = preview.items;
  if (items && items.some((item) => item.transfer !== null)) {
    if (preview.kind !== "signDataItem" && preview.kind !== "batchSignDataItem") return null;
    const transfers: TransferRequest["transfers"] = [];
    const others: TransferRequest["others"] = [];
    items.forEach((item, index) => {
      const part = {
        tags: item.tags,
        decodedData: item.decodedData,
        dataSize: item.dataSize,
        ...(item.dataTruncated ? { dataTruncated: true as const } : {}),
        ...(item.dataTooLarge ? { dataTooLarge: true as const } : {}),
        dataIndex: index,
        payloadHash: item.payloadHash,
      };
      if (item.transfer) {
        const { token, tokenTicker, tokenDenomination, amount, recipient, collectible, tokenImpersonating } = item.transfer;
        transfers.push({
          ...line(
            token,
            tokenTicker,
            tokenDenomination,
            collectible ? COLLECTIBLE_TRANSFER_QUANTITY : amount,
            recipient,
            collectible,
          ),
          otherTags: otherTags(item.tags, "ao").length,
          ...(tokenImpersonating ? { impersonating: true as const } : {}),
          part,
          index,
        });
      } else {
        others.push({
          ...part,
          target: item.target,
          index,
          ...(item.unreadableTokenTransfer ? { unreadableTokenTransfer: true } : {}),
        });
      }
    });
    const unreadable = items.some((item) => item.unreadableTokenTransfer === true);
    return {
      transfers,
      others,
      fee: null,
      method: preview.kind,
      itemCount: items.length,
      ...(unreadable ? { unreadableTokenTransfer: true } : {}),
    };
  }
  if (preview.recipient === null || items || preview.nameTarget || preview.kind === "setNameTarget") return null;
  const transfer = line(
    preview.collectible ? preview.collectible.id : preview.token,
    preview.tokenTicker,
    preview.tokenDenomination,
    preview.collectible ? "1" : (preview.amount ?? "0"),
    preview.recipient,
    preview.collectible,
  );
  const walletSend = preview.kind === "transfer";
  const reader = preview.collectible || preview.token !== null ? "l1" : "plain";
  return {
    transfers: [
      {
        ...transfer,
        otherTags: otherTags(preview.tags, reader).length,
        ...(preview.tokenImpersonating ? { impersonating: true as const } : {}),
        part: {
          tags: preview.tags,
          decodedData: preview.decodedData,
          dataSize: preview.dataSize,
          ...(preview.dataTruncated ? { dataTruncated: true as const } : {}),
          payloadHash: walletSend ? null : preview.payloadHash,
        },
        index: 0,
      },
    ],
    others: [],
    fee: preview.fee,
    method: walletSend ? null : preview.kind,
    itemCount: 1,
    ...(preview.unreadableTokenTransfer ? { unreadableTokenTransfer: true } : {}),
    ...(preview.unreadableNameTarget ? { unreadableNameTarget: true } : {}),
  };
}

type TokenScale = { processId: string; denomination: number | null; ticker: string | null; impersonating?: true };

// Returns null when any payload moves nothing. Scales only the token the preview resolved; another target stays unscaled.
export function transferRequestFromDevice(
  summaries: DeviceSigningSummary[],
  scale: TokenScale | undefined,
  collectible: CollectibleRef | null | undefined,
): TransferRequest | null {
  const transfers: TransferRequest["transfers"] = [];
  let fee: bigint | null = null;
  const addFee = (value: string) => {
    fee = (fee ?? 0n) + BigInt(value);
  };
  const empty: SignedPart = { tags: [], decodedData: null, payloadHash: null };
  for (const [index, summary] of summaries.entries()) {
    if (summary.kind === "transaction" && summary.recipient !== null) {
      transfers.push({ ...line(null, null, null, summary.quantity, summary.recipient), part: empty, index });
      addFee(summary.fee);
    } else if (summary.kind === "aoTransfer" || summary.kind === "l1TokenTransfer") {
      const known = scale?.processId === summary.process ? scale : undefined;
      const collectibleRef =
        summary.kind === "aoTransfer" &&
        collectible?.id === summary.process &&
        summary.quantity === COLLECTIBLE_TRANSFER_QUANTITY
          ? collectible
          : undefined;
      transfers.push({
        ...(collectibleRef
          ? line(summary.process, null, 0, COLLECTIBLE_TRANSFER_QUANTITY, summary.recipient, collectibleRef)
          : line(summary.process, known?.ticker ?? null, known?.denomination ?? null, summary.quantity, summary.recipient)),
        ...(known?.impersonating ? { impersonating: true as const } : {}),
        part: empty,
        index,
      });
      if (summary.kind === "l1TokenTransfer") addFee(summary.fee);
    } else if (summary.kind === "collectibleTransfer") {
      const ref = collectible?.id === summary.asset ? collectible : { id: summary.asset };
      transfers.push({ ...line(summary.asset, null, 0, "1", summary.recipient, ref), part: empty, index });
      addFee(summary.fee);
    } else {
      return null;
    }
  }
  if (transfers.length === 0) return null;
  const unreadable = summaries.some((summary) => summary.kind === "transaction" && summary.unreadableTokenTransfer === true);
  return {
    transfers,
    others: [],
    fee: fee === null ? null : String(fee),
    itemCount: summaries.length,
    ...(unreadable ? { unreadableTokenTransfer: true } : {}),
  };
}

export function recipientsOf(request: TransferRequest): string[] {
  return [...new Set(request.transfers.map((transfer) => transfer.recipient))];
}

const NARROW_NBSP = " ";

// Grouped with narrow no-break spaces. A number never wraps mid-way.
export function groupDigits(atomic: string): string {
  return atomic.replace(/\B(?=(\d{3})+(?!\d))/g, NARROW_NBSP);
}

export function isUnknownScale(transfer: TransferLine): boolean {
  return !transfer.collectible && transfer.denomination === null;
}

export function amountText(transfer: TransferLine, locale: string): string {
  if (transfer.collectible) return "1";
  if (transfer.denomination === null) return groupDigits(transfer.amount);
  if (transfer.token === null) return localizeAmount(formatWinstonAsAr(transfer.amount, AR_DENOMINATION), locale);
  return localizeAmount(formatAtomicAsDisplay(transfer.amount, transfer.denomination, transfer.denomination), locale);
}

// An unknown scale reads as raw units. A ticker with no confirmed scale would misstate the amount.
export function unitText(transfer: TransferLine, t: TFunction): string {
  if (transfer.token === null) return "AR";
  if (transfer.denomination === null) return t("transferReview.rawUnits");
  if (transfer.ticker !== null && transfer.ticker !== transfer.token) return displayTicker(transfer.ticker);
  return truncateAddress(transfer.token, 6);
}

export function glyphLabel(transfer: TransferLine): string {
  if (transfer.token === null) return "AR";
  if (transfer.denomination === null || transfer.ticker === null || transfer.ticker === transfer.token) return "?";
  // Initials have no room for the `<U+XXXX>` form. Hidden characters are dropped instead.
  const visible = escapeHiddenCharacters(displayTicker(transfer.ticker)).filter((part) => typeof part === "string").join("");
  return visible.trim() === "" ? "?" : visible.slice(0, 2).toUpperCase();
}

export function logoFor(transfer: TransferLine, context: TransferContext): string | undefined {
  if (!(context.tokenLogos ?? true) || transfer.collectible) return undefined;
  if (transfer.token === null) return DEFAULT_AR_TOKEN.logoUrl;
  if (transfer.denomination === null) return undefined;
  if (transfer.token === DEFAULT_AO_TOKEN.processId) return DEFAULT_AO_TOKEN.logoUrl;
  const balance = tokenBalance(context, transfer.token);
  return balance ? shownTokenLogo(balance, context.visibility ?? {}, true) : undefined;
}

function tokenBalance(context: TransferContext, processId: string): TokenBalance | undefined {
  return context.balances?.tokenBalances.find((balance) => balance.processId === processId && balance.available !== false);
}

function priceOf(context: TransferContext, transfer: TransferLine): number | undefined {
  if (transfer.collectible || transfer.denomination === null || !context.currency) return undefined;
  // A price in the token being sent would only repeat the amount.
  if (context.currency === (transfer.token === null ? "AR" : transfer.token === DEFAULT_AO_TOKEN.processId ? "AO" : null)) return undefined;
  const price = context.prices?.find((entry) => entry.processId === transfer.token)?.price;
  return typeof price === "number" ? price : undefined;
}

function fiatNumber(context: TransferContext, transfer: TransferLine): number | undefined {
  const price = priceOf(context, transfer);
  if (price === undefined || transfer.denomination === null) return undefined;
  return Number(formatAtomicAsDisplay(transfer.amount, transfer.denomination, transfer.denomination)) * price;
}

export function fiatText(context: TransferContext, transfer: TransferLine): string | undefined {
  const value = fiatNumber(context, transfer);
  return value === undefined || !context.currency ? undefined : approxCurrency(value, context.currency);
}

// "< $0.01" instead of "$0.00" for a value that would otherwise round to zero and read as worthless.
function approxCurrency(value: number, currency: NonNullable<TransferContext["currency"]>): string {
  const step = currencyStep(value, currency);
  return value > 0 && value < step ? `< ${formatCurrencyValue(step, currency)}` : `≈ ${formatCurrencyValue(value, currency)}`;
}

export function totalFiatText(context: TransferContext, transfers: TransferLine[]): string | undefined {
  const values = transfers.map((transfer) => fiatNumber(context, transfer));
  if (!context.currency || values.some((value) => value === undefined)) return undefined;
  const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  return approxCurrency(total, context.currency);
}

const FEE_SIGNIFICANT_DIGITS = 3n;

// Rounded up. It never reads lower than what is actually paid.
export function feeText(fee: string | null, t: TFunction, locale: string): string {
  if (fee === null) return t("transferReview.none");
  const winston = BigInt(fee);
  const digits = BigInt(winston.toString().length);
  const unit = digits > FEE_SIGNIFICANT_DIGITS ? 10n ** (digits - FEE_SIGNIFICANT_DIGITS) : 1n;
  const rounded = ((winston + unit - 1n) / unit) * unit;
  return `${localizeAmount(formatWinstonAsAr(String(rounded), AR_DENOMINATION), locale)} AR`;
}

export function feeFiatText(fee: string | null, context: TransferContext): string | undefined {
  if (fee === null || !context.currency || context.currency === "AR") return undefined;
  const price = context.prices?.find((entry) => entry.processId === null)?.price;
  if (typeof price !== "number") return undefined;
  return approxCurrency(Number(formatAtomicAsDisplay(fee, AR_DENOMINATION, AR_DENOMINATION)) * price, context.currency);
}

export interface BalanceAfterPart {
  amount: string;
  ticker: string | null;
}

export function balanceAfterParts(context: TransferContext, request: TransferRequest, locale: string): BalanceAfterPart[] | undefined {
  const balances = context.balances;
  if (!balances) return undefined;
  const spent = new Map<string | null, { transfer: TransferLine; total: bigint }>();
  for (const transfer of request.transfers) {
    if (transfer.collectible) continue;
    const entry = spent.get(transfer.token);
    spent.set(transfer.token, { transfer, total: (entry?.total ?? 0n) + BigInt(transfer.amount) });
  }
  if (request.fee !== null && spent.has(null)) {
    spent.get(null)!.total += BigInt(request.fee);
  }
  const parts: BalanceAfterPart[] = [];
  for (const [token, { transfer, total }] of spent) {
    const held = token === null ? balances.arBalance : tokenBalance(context, token)?.quantity;
    if (held === undefined || !/^\d+$/.test(held)) continue;
    const left = BigInt(held) - total;
    if (left < 0n) continue;
    if (context.balancesHidden) {
      parts.push({ amount: HIDDEN_AMOUNT, ticker: null });
    } else if (transfer.denomination === null) {
      parts.push({ amount: groupDigits(left.toString()), ticker: null });
    } else {
      const ticker = token === null ? "AR" : transfer.ticker !== null && transfer.ticker !== token ? displayTicker(transfer.ticker) : null;
      parts.push({ amount: formatTokenAmount(left.toString(), transfer.denomination, locale), ticker: ticker?.trim() ? ticker : null });
    }
  }
  return parts.length > 0 ? parts : undefined;
}

export function warningReasons(request: TransferRequest, t: TFunction): string[] {
  const reasons: string[] = [];
  if (request.unreadableTokenTransfer) reasons.push(t("transferReview.unreadableTokenTransfer"));
  if (request.unreadableNameTarget) reasons.push(t("transferReview.unreadableNameTarget"));
  if (request.transfers.some(isUnknownScale)) reasons.push(t("transferReview.unknownDecimals"));
  if (request.transfers.some(isImpersonating)) reasons.push(t("transferReview.impersonatingToken"));
  return reasons;
}

function isImpersonating(transfer: TransferLine): boolean {
  return transfer.impersonating === true;
}

/** The review then opens its Details on the tags. */
export function needsTagCheck(request: TransferRequest): boolean {
  return request.unreadableTokenTransfer === true || request.unreadableNameTarget === true;
}

function alwaysWarns(request: TransferRequest): boolean {
  return needsTagCheck(request) || request.transfers.some(isUnknownScale) || request.transfers.some(isImpersonating);
}

export function showsWarning(request: TransferRequest, risk: RecipientRisk | null): boolean {
  if (alwaysWarns(request)) return true;
  if (!risk) return false;
  return risk.firstTime || risk.lookalikeOf !== null || risk.unchecked === true;
}

export function showsRisk(request: TransferRequest, risk: RecipientRisk | null): boolean {
  if (alwaysWarns(request)) return true;
  if (!risk) return false;
  return risk.lookalikeOf !== null || risk.unchecked === true;
}

export function methodText(request: TransferRequest, t: TFunction): string | undefined {
  if (request.method === undefined) return undefined;
  return request.method ?? t("transferReview.walletSend");
}

export function requestTypeText(origin: string, request: TransferRequest, t: TFunction): string {
  if (request.transfers.length > 1) return t("transferReview.transfersCount", { count: request.transfers.length });
  if (request.transfers[0]?.collectible) return t("transferReview.sendCollectible");
  return origin === WALLET_APPROVAL_ORIGIN ? t("transferReview.send") : t("transferReview.transferRequest");
}
