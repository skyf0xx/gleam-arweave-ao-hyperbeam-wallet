import type { DisplayCurrency, RuntimePort, WalletSummary } from "@gleam/core";
import { AccountAvatar, MemorableAddress } from "@gleam/ui/src/components/wallet/index.ts";
import { CopyButton } from "@gleam/ui/src/primitives/copy-button.tsx";
import { useCopy } from "@gleam/ui/src/primitives/use-copy.ts";
import { formatCurrencyValue, HIDDEN_AMOUNT } from "@gleam/ui/src/format/currency.ts";
import { truncateAddress } from "@gleam/ui/src/format/truncate-address.ts";
import { useAddressIdentity } from "../../../address-identity";
import { useIsAirgapWallet } from "../../../airgap-wallet";
import { useLocale, useT } from "../../../i18n";
import { useWalletValue } from "./useWalletValue";
import { CARD_EDGE, cardWash } from "./cardSurface";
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
 * strip (avatar, name, short address, value); the active wallet's card is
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
      <div className="relative flex h-[60px] items-center gap-1 pl-4 pr-1">
        {/* The switch button's ::after spans the strip, so the whole strip switches while copy and manage, raised over it, stay their own targets. */}
        <button
          type="button"
          disabled={switching}
          onClick={onSwitch}
          aria-current={active ? "true" : undefined}
          // The open card is already the active wallet, so its strip shows no pointer: a click there does nothing.
          className={`flex min-w-0 items-center gap-3 text-left after:absolute after:inset-0 after:content-[''] disabled:opacity-60 ${active ? "cursor-default!" : ""}`}
        >
          <span className="relative flex-shrink-0">
            <AccountAvatar svgMarkup={avatarSvg} label={t("walletSwitcher.avatarOf", { name: wallet.name })} size={28} />
            {active ? (
              <span aria-hidden="true" className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-positive ring-2 ring-surface" />
            ) : null}
          </span>
          <span className="flex min-w-0 items-baseline gap-2 text-body">
            <span className="truncate font-semibold text-foreground">{wallet.name}</span>
            {methodLabel ? <span className="shrink-0 text-label text-muted">{methodLabel}</span> : null}
          </span>
        </button>
        <span className="min-w-2 flex-1" />
        {/* The open card shows the whole address below, so its strip leaves the short one out. Closed cards set the
            short address against a value slot wide enough for most amounts, so addresses line up whatever the name. */}
        {active ? (
          // The open card's one bright figure, top right like a card's balance, a step under the main screen's.
          valueText ? <span className="shrink-0 whitespace-nowrap text-h2 font-semibold tabular-nums text-foreground dark:font-medium">{valueText}</span> : null
        ) : (
          <>
            {/* Raised over the switch button's ::after, so a click on the address copies it rather than switching. */}
            <CopyOnClick onCopy={copy} className="relative z-10 shrink-0">
              <span translate="no" className="font-mono text-caption text-muted">
                {truncateAddress(wallet.address, 4, 4)}
              </span>
            </CopyOnClick>
            {copyButton}
            <span className="min-w-[4.5rem] shrink-0 whitespace-nowrap text-right font-semibold tabular-nums text-foreground">{valueText}</span>
          </>
        )}
        <button
          type="button"
          aria-label={t("walletSwitcher.manage", { name: wallet.name })}
          onClick={onManage}
          className="relative z-10 flex h-11 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:text-foreground"
        >
          <ChevronRightIcon />
        </button>
      </div>
      {active ? (
        <div className="gleam-card-open flex flex-col items-start gap-2 px-4 pb-4 pt-1">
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
