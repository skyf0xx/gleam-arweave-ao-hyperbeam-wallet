import type { ActivityEntry, CollectibleRef, TokenBalance } from "@gleam/core";
import { explorerUrlFor } from "@gleam/core";
import { truncateAddress } from "@gleam/ui/src/format/truncate-address.ts";
import { formatTokenAmount } from "./formatTokenAmount";
import { displayTicker } from "./formatWinston";
import type { TFunction } from "../../../i18n";

/**
 * An activity entry carries only the AO token's process id, not its
 * denomination, so its amount is scaled using the matching live balance
 * instead. Falls back to the raw atomic amount and a shortened process
 * id when no matching balance is loaded, rather than mislabeling the
 * entry as AR.
 *
 * A match marked unavailable, from a failed read or an unconfirmed
 * denomination, is treated the same as no match. Its denomination can't
 * be trusted to scale the amount: that would show a wrong, guessed
 * figure, which the unavailable state exists to prevent. Its ticker is
 * still used when it was actually resolved, since identity can be known
 * even when the balance isn't.
 */
export function formatActivityAmount(entry: { amount: string | null; token?: string | null }, tokenBalances: TokenBalance[] | undefined, locale: string): string {
  if (entry.amount === null) return "—";
  if (!entry.token) return `${formatTokenAmount(entry.amount, 12, locale)} AR`;

  const match = tokenBalances?.find((token) => token.processId === entry.token);
  if (match && match.available !== false) {
    return `${formatTokenAmount(entry.amount, match.denomination, locale)} ${displayTicker(match.ticker)}`;
  }

  const ticker = match && match.ticker !== entry.token ? match.ticker : entry.token;
  return `${entry.amount} ${displayTicker(ticker)}`;
}

/**
 * A swap order names the asset by its ticker when the user added it, else
 * by a shortened process id: a discovered token's ticker is its own claim.
 */
export function swapAssetLabel(processId: string, tokenBalances: TokenBalance[] | undefined): string {
  const match = tokenBalances?.find((token) => token.processId === processId);
  return match && match.source !== "discovered" && match.ticker !== processId ? displayTicker(match.ticker) : truncateAddress(processId, 6);
}

export function collectibleLabel(t: TFunction, collectible: CollectibleRef): string {
  return collectible.name ?? t("mainScreen.collectible");
}

export function openInExplorer(path: string): void {
  window.open(explorerUrlFor(path), "_blank", "noopener,noreferrer");
}

// A collectible is the thing moved, not the counterparty, so it keeps the "Sent · Beam #1" form.
export function activityTitle(t: TFunction, type: "send" | "receive" | "upload", target: string, isCollectible: boolean): string {
  if (isCollectible) return t("mainScreen.activityTitle", { verb: activityVerb(t, type), target });
  if (type === "send") return t("mainScreen.activitySentTo", { target });
  if (type === "receive") return t("mainScreen.activityReceivedFrom", { target });
  return t("mainScreen.activityTitle", { verb: activityVerb(t, type), target });
}

const DATA_SIZE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"] as const;

export function formatDataSize(bytes: string, locale: string): string {
  let value = Number(bytes);
  let unit = 0;
  while (value >= 1000 && unit < DATA_SIZE_UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: DATA_SIZE_UNITS[unit],
    // CLDR's short form of "byte" is "byte" for every count in English; the long form plurals it.
    unitDisplay: unit === 0 ? "long" : "short",
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value);
}

// The upload's owner is this wallet, so its address says nothing; the content type says what went up.
export function uploadTitle(t: TFunction, entry: ActivityEntry): string {
  const contentType = entry.tags.find((tag) => tag.name.toLowerCase() === "content-type")?.value.trim();
  return t("mainScreen.activityTitle", { verb: t("mainScreen.verbUploaded"), target: contentType || truncateAddress(entry.txId, 6) });
}

function activityVerb(t: TFunction, type: "send" | "receive" | "upload"): string {
  if (type === "send") return t("mainScreen.verbSent");
  if (type === "receive") return t("mainScreen.verbReceived");
  return t("mainScreen.verbUploaded");
}
