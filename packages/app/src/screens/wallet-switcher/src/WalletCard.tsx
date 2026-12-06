import type { DisplayCurrency, RuntimePort, WalletSummary } from "@gleam/core";
import { AccountAvatar, MemorableAddress, ShortAddress } from "@gleam/ui/src/components/wallet/index.ts";
import { CopyButton } from "@gleam/ui/src/primitives/copy-button.tsx";
import { useCopy } from "@gleam/ui/src/primitives/use-copy.ts";
import { formatCurrencyValue, HIDDEN_AMOUNT } from "@gleam/ui/src/format/currency.ts";
import { useAddressIdentity } from "../../../address-identity";
import { useIsAirgapWallet } from "../../../airgap-wallet";
import { useLocale, useT } from "../../../i18n";
import { useWalletValue } from "./useWalletValue";
import { CARD_EDGE, cardWash } from "./cardSurface";
import { CardWatermark } from "./CardWatermark";
import { CopyOnClick } from "./CopyOnClick";

// JWK is what nearly every wallet is, so only the other methods get a label.
// Hardware brands stay untranslated.
const WALLET_METHOD_LABEL: Record<Exclude<WalletSummary["method"], "watch">, string | null> = {
  jwk: null,
  ethereum: "Ethereum",
  ledger: "Ledger",
  keystone: "Keystone",
};

export interface WalletCardProps {
  runtime: RuntimePort;
  wallet: WalletSummary;
  active: boolean;
  switching: boolean;
  /** The first card of a stack sits flat; each later one tucks over the card above it. */
  first: boolean;
  currency: DisplayCurrency | undefined;
  masked: boolean;
  onSwitch: () => void;
  onManage: () => void;
}

/**
 * One wallet as a card in its group's stack. A closed card shows only its
 * strip (avatar, name over a short address, value); the active wallet's card is
 * open in its place in the list, with the whole address.
 */
export function WalletCard({ runtime, wallet, active, switching, first, currency, masked, onSwitch, onManage }: WalletCardProps) {
  const t = useT();
  const locale = useLocale();
  const identity = useAddressIdentity();
  const avatarSvg = identity.avatarSvg(wallet.address);
  const airgap = useIsAirgapWallet(wallet);
  const value = useWalletValue(runtime, wallet.address, currency, active);
  // Held back while the air-gapped check runs, so a phone isn't called a Keystone for a frame.
  const methodLabel =
    wallet.method === "watch"
      ? null
      : wallet.method === "keystone" && airgap !== false
        ? airgap
          ? t("common.airgapWallet")
          : null
        : WALLET_METHOD_LABEL[wallet.method];
  const { copied, copy } = useCopy(wallet.address);
  const valueText = value === undefined || currency === undefined ? null : masked ? HIDDEN_AMOUNT : formatCurrencyValue(value, currency, locale);
  const copyButton = (
    <CopyButton
      copied={copied}
      onCopy={copy}
      label={copied ? t("walletSwitcher.addressCopied", { name: wallet.name }) : t("walletSwitcher.copyAddressOf", { name: wallet.name })}
      title={copied ? t("walletSwitcher.copied") : t("walletSwitcher.copyAddress")}
      iconSize={14}
      className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted hover:text-foreground phone:h-11 phone:w-11"
    />
  );

  return (
    // The next card always covers this one's foot, so only the top is rounded: a rounded
    // foot peeking past the next card's corners would read as a row's edge, not a card's.
    <div
      data-stack-key={wallet.id}
      className={`relative overflow-hidden rounded-t-2xl pb-3 ${CARD_EDGE} ${first ? "" : "-mt-3"}`}
      style={{ background: cardWash(avatarSvg, active ? "open" : "closed") }}
    >
      {active ? <CardWatermark avatarSvg={avatarSvg} /> : null}
      {/* Two lines beside the avatar, name over address, so neither gives way to the value: the address sits under
          the name rather than in the strip, where a phone's touch-sized copy button left the name a single letter. */}
      <div className="relative grid min-h-[60px] grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 py-2 pl-4 pr-1">
        <span className="row-span-2 flex-shrink-0">
          <AccountAvatar svgMarkup={avatarSvg} label={t("walletSwitcher.avatarOf", { name: wallet.name })} size={28} />
        </span>
        {/* The switch button's ::after spans the strip, so the whole strip switches while copy and manage, raised over it, stay their own targets. */}
        <button
          type="button"
          disabled={switching}
          onClick={onSwitch}
          aria-current={active ? "true" : undefined}
          // The open card is already the active wallet, so its strip shows no pointer: a click there does nothing.
          className={`col-start-2 row-start-1 flex min-w-0 items-baseline gap-2 text-left text-body after:absolute after:inset-0 after:content-[''] disabled:opacity-60 ${active ? "cursor-default! row-span-2" : ""}`}
        >
          <span className="truncate font-semibold text-foreground">{wallet.name}</span>
          {methodLabel ? <span className="shrink-0 text-label text-muted">{methodLabel}</span> : null}
        </button>
        {/* The open card shows the whole address below, so its strip leaves the short one out. */}
        {active ? null : (
          // The row's empty end is left to the switch button. One line's height and a copy slot narrower than the
          // phone's touch-sized button, which overflows both, so the button takes no room from the address or the name.
          // A narrow card keeps fewer characters at each end rather than cutting off the tail people compare.
          <span className="@container col-start-2 row-start-2 block min-w-0">
            <span className="relative z-10 inline-flex h-5 max-w-full items-center align-top">
              <CopyOnClick onCopy={copy} className="shrink-0">
                <ShortAddress address={wallet.address} ends={2} className="hidden text-caption @[9.5rem]:inline-flex" />
                <ShortAddress address={wallet.address} ends={1} className="text-caption @[9.5rem]:hidden" />
              </CopyOnClick>
              <span className="flex w-7 shrink-0 justify-center">{copyButton}</span>
            </span>
          </span>
        )}
        {/* One size on every card, so the figures read as one column to compare. */}
        <span className="col-start-3 row-span-2 row-start-1 min-w-[4.5rem] shrink-0 whitespace-nowrap text-right font-semibold tabular-nums text-foreground">
          {valueText}
        </span>
        <button
          type="button"
          aria-label={t("walletSwitcher.manage", { name: wallet.name })}
          onClick={onManage}
          className="relative z-10 col-start-4 row-span-2 row-start-1 flex h-11 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:text-foreground"
        >
          <ChevronRightIcon />
        </button>
      </div>
      {active ? (
        <div className="gleam-card-open relative flex flex-col items-start gap-2 px-4 pb-4 pt-1">
          <span className="text-label font-medium text-positive">{t("walletSwitcher.active")}</span>
          <CopyOnClick onCopy={copy} className="block w-full">
            <MemorableAddress address={wallet.address} emphasisPick={identity.emphasisPick} trailing={copyButton} className="-ml-[0.35ch]" />
          </CopyOnClick>
        </div>
      ) : null}
    </div>
  );
}

/** Opens the wallet's own page, so it reads as a way in, not a menu. */
function ChevronRightIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m9 18 6-6-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
