import { useRef, useState } from "react";
import type { RuntimePort, WalletSummary } from "@gleam/core";
import { NetworkErrorBanner, SkeletonRow } from "@gleam/ui/src/components/wallet/index.ts";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { useLocale, useT } from "../../../i18n";
import { errorText } from "../../../i18n/errors";
import { useWalletState } from "../../activity";
import { useSwitchWallet } from "./useSwitchWallet";
import { WalletCard } from "./WalletCard";
import { CARD_EDGE } from "./cardSurface";
import { useStackSettle } from "./useStackSettle";
import { groupSeedAccounts, orderByKind } from "./orderByKind";
import { useDisplaySettings } from "../../../display-settings";

export interface WalletSwitcherViewProps {
  runtime: RuntimePort;
  initialWallets?: WalletSummary[];
  initialActiveWalletId?: string | null;
  onSwitched: (walletId: string) => void;
  onBack: () => void;
  onAddWallet: () => void;
  onManage: (walletId: string) => void;
}

/** "Wallet 2" before "Wallet 10", and case and accents don't split names apart. */
export function sortByName(wallets: WalletSummary[], locale: string): WalletSummary[] {
  return [...wallets].sort((a, b) => a.name.localeCompare(b.name, locale, { numeric: true, sensitivity: "base" }));
}

export function WalletSwitcherView({ runtime, initialWallets, initialActiveWalletId = null, onSwitched, onBack, onAddWallet, onManage }: WalletSwitcherViewProps) {
  const t = useT();
  const locale = useLocale();
  const walletsQuery = useWalletState(runtime, {
    recordActivity: true,
    ...(initialWallets?.length
      ? { placeholderData: { wallets: initialWallets, activeWalletId: initialActiveWalletId, session: null } }
      : {}),
  });
  const wallets = walletsQuery.data?.wallets ?? [];
  const activeWalletId = walletsQuery.data?.activeWalletId ?? null;
  const switchMutation = useSwitchWallet(runtime);
  const { settings: displaySettings } = useDisplaySettings(runtime);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const error = switchError ?? (walletsQuery.isError ? errorText(walletsQuery.error) : null);
  const switchingId = switchMutation.isPending ? switchMutation.variables : null;
  const openId = switchingId ?? activeWalletId;
  const stackRef = useRef<HTMLDivElement>(null);
  useStackSettle(stackRef, openId);

  const handleSwitch = (walletId: string) => {
    if (walletId === activeWalletId) return;
    switchMutation.mutate(walletId, {
      onSuccess: () => onSwitched(walletId),
      onError: (caught) => setSwitchError(errorText(caught)),
    });
  };

  return (
    <div className="flex min-h-full flex-col" role="dialog" aria-label={t("walletSwitcher.switchWallet")}>
      {error ? (
        <NetworkErrorBanner
          onRetry={() => {
            setSwitchError(null);
            void walletsQuery.refetch();
          }}
          retrying={walletsQuery.isFetching}
        />
      ) : null}

      <ScreenHeader title={t("walletSwitcher.wallets")} onBack={onBack} />

      <div className="px-3.5 phone:px-5 pb-3 pt-4">
        <div ref={stackRef} className="relative">
          {walletsQuery.isPending ? (
            <>
              <SkeletonRow />
              <SkeletonRow />
            </>
          ) : (
            orderByKind(groupSeedAccounts(sortByName(wallets, locale))).map((wallet, index) => (
              <WalletCard
                key={wallet.id}
                runtime={runtime}
                wallet={wallet}
                active={wallet.id === openId}
                switching={switchingId === wallet.id}
                first={index === 0}
                currency={displaySettings?.currency}
                masked={displaySettings?.balancesHidden ?? false}
                onSwitch={() => handleSwitch(wallet.id)}
                onManage={() => onManage(wallet.id)}
              />
            ))
          )}
          <button
            type="button"
            data-stack-key="add-wallet"
            onClick={onAddWallet}
            className={`relative flex aspect-[1.586] w-full items-start rounded-2xl bg-surface text-left ${CARD_EDGE} ${wallets.length > 0 ? "-mt-3" : ""}`}
          >
            <span className="flex h-[60px] items-center gap-3 pl-4">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-line text-muted">
                <PlusIcon />
              </span>
              <span className="text-body font-semibold text-foreground">{t("walletSwitcher.addWallet")}</span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
