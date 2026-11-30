import type { WalletSummary } from "@gleam/core";
import { AccountAvatar } from "@gleam/ui/src/components/wallet/index.ts";
import { truncateAddress } from "@gleam/ui/src/format/truncate-address.ts";
import { CopyButton } from "@gleam/ui/src/primitives/copy-button.tsx";
import { useCopy } from "@gleam/ui/src/primitives/use-copy.ts";
import { useAddressIdentity } from "../../../address-identity";
import { useT } from "../../../i18n";

export interface AccountPillProps {
  wallet: WalletSummary;
  onOpenWalletSwitcher: () => void;
}

/** The active wallet's avatar, name and address at the top of a home screen; it opens the wallet switcher. */
export function AccountPill({ wallet, onOpenWalletSwitcher }: AccountPillProps) {
  const t = useT();
  const identity = useAddressIdentity();
  const { copied, copy } = useCopy(wallet.address);

  return (
    // The copy button can't nest inside the pill's button, so the wrapper carries the shared hover background.
    <div className="group -ml-3 flex min-w-0 items-center rounded-lg pr-1 hover:bg-hover phone:ml-0 phone:pr-0">
      <button
        type="button"
        onClick={onOpenWalletSwitcher}
        aria-haspopup="dialog"
        aria-label={t("mainScreen.accountDetails", { name: wallet.name, address: wallet.address })}
        className="flex min-w-0 items-center gap-2 rounded-lg py-1.5 pl-0 pr-1 phone:min-h-11 phone:gap-2.5"
      >
        <AccountAvatar svgMarkup={identity.avatarSvg(wallet.address)} label={t("mainScreen.avatarOf", { name: wallet.name })} size={24} />
        <span className="truncate text-label layered:text-muted">{wallet.name}</span>
        <span className="truncate font-mono text-label text-faint">{truncateAddress(wallet.address, 6)}</span>
      </button>
      <CopyButton
        copied={copied}
        onCopy={copy}
        label={copied ? t("mainScreen.addressCopied") : t("mainScreen.copyAddress")}
        title={copied ? t("mainScreen.copied") : t("mainScreen.copyAddress")}
        reveal
        tone="muted"
        className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md transition-opacity focus-visible:opacity-100 group-hover:opacity-100 phone:opacity-100 phone:hit-target"
      />
    </div>
  );
}
