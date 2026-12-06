import type { ReactNode } from "react";
import type { RuntimePort, WalletSummary } from "@gleam/core";
import { AccountAvatar, MemorableAddress } from "@gleam/ui/src/components/wallet/index.ts";
import { formatCurrencyValue, HIDDEN_AMOUNT } from "@gleam/ui/src/format/currency.ts";
import { useAddressIdentity } from "../../../address-identity";
import { useDisplaySettings } from "../../../display-settings";
import { useLocale, useT } from "../../../i18n";
import { useWalletValue } from "./useWalletValue";
import { cardWash } from "./cardSurface";
import { CardWatermark } from "./CardWatermark";
import { CopyOnClick } from "./CopyOnClick";

export interface WalletFaceCardProps {
  runtime: RuntimePort;
  wallet: Pick<WalletSummary, "address">;
  /** Shown as typed, so a rename shows on the card before it is saved. */
  name: string;
  /** Beside the name, for a wallet that isn't a plain keyfile. */
  label: string | null;
  /** Set at the end of the address's last row. */
  copyButton: ReactNode;
  /** A click on the address copies it too; the button is its visible sign. */
  onCopyAddress: () => void;
}

/**
 * A wallet's own page opens on the same card that was open in the switcher:
 * its colour, name, value and whole address. The page below it is the
 * card's back.
 */
export function WalletFaceCard({ runtime, wallet, name, label, copyButton, onCopyAddress }: WalletFaceCardProps) {
  const t = useT();
  const locale = useLocale();
  const identity = useAddressIdentity();
  const avatarSvg = identity.avatarSvg(wallet.address);
  const { settings } = useDisplaySettings(runtime);
  const currency = settings?.currency;
  const value = useWalletValue(runtime, wallet.address, currency, false);
  const valueText =
    value === undefined || currency === undefined ? null : settings?.balancesHidden ? HIDDEN_AMOUNT : formatCurrencyValue(value, currency, locale);

  return (
    // On the phone, a bank card's proportions (ID-1, 85.60 × 53.98 mm), with the address at its foot where a card's number sits.
    // The wider extension popup takes a flatter 1.8:1, or the card fills the screen above the fold.
    // Silica's sky is a tint itself, so there the fill alone loses the card's edge and it takes the stack's hairline.
    <div
      className="relative flex aspect-[1.8] phone:aspect-[1.586] flex-col justify-between overflow-hidden rounded-2xl silica:shadow-[0_0_0_0.5px_rgba(15,23,42,0.07)]"
      style={{ background: cardWash(avatarSvg, "face") }}>
      <CardWatermark avatarSvg={avatarSvg} />
      <div className="relative flex h-[60px] items-center gap-3 px-4">
        <AccountAvatar svgMarkup={avatarSvg} label={t("walletDetail.avatarOf", { name })} size={28} />
        <span className="flex min-w-0 flex-1 items-baseline gap-2 text-body">
          <span className="truncate font-semibold text-foreground">{name}</span>
          {label ? <span className="shrink-0 truncate text-label text-muted">{label}</span> : null}
        </span>
        {valueText ? <span className="shrink-0 whitespace-nowrap text-h2 font-semibold tabular-nums text-foreground dark:font-medium">{valueText}</span> : null}
      </div>
      <div className="relative px-4 pb-4 pt-1">
        <CopyOnClick onCopy={onCopyAddress} className="block">
          <MemorableAddress address={wallet.address} emphasisPick={identity.emphasisPick} trailing={copyButton} className="-ml-[0.35ch]" />
        </CopyOnClick>
      </div>
    </div>
  );
}
