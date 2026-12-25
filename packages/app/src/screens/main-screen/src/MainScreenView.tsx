import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { isWatchWalletMethod, type Collectible, type PortfolioHistoryRange, type PortfolioScope, type RuntimePort, type TokenBalance, type WalletSummary } from "@gleam/core";
import { LoadingBar, PullToRefreshIndicator, useFreshAfterCache, usePullToRefresh } from "@gleam/ui";
import { PortfolioChart, SendReceiveActions } from "@gleam/ui/src/components/wallet/index.ts";
import { formatCurrencyValue, formatPercent, HIDDEN_AMOUNT } from "@gleam/ui/src/format/currency.ts";
import { Beam } from "@gleam/ui/src/primitives/beam.tsx";
import { useLocale, useT } from "../../../i18n";
import { useDisplaySettings } from "../../../display-settings";
import { useActivity } from "../../activity";
import { useCollectibles, useReferences } from "../../activity";
import { useNetworkSettings } from "./useNetworkSettings";
import { CollectiblesGallery } from "../../collectibles/index.tsx";
import { useBalances } from "../../activity";
import { usePortfolioHistory } from "./usePortfolioHistory";
import { PANEL_GAP_PX, useTabSwipe } from "./useTabSwipe";
import { useListDock } from "./useListDock";
import { useOtherWallets } from "../../activity";
import { useContacts } from "../../activity";
import { useOrderbookPrices, useTokenPrices } from "./useTokenPrices";
import { MainScreenNotice, type MainScreenNoticeProps } from "./MainScreenNotice";
import { useCollectiblesCatchUp } from "./useCollectiblesCatchUp";
import { SiteWalletCard, type SiteWalletCardProps } from "../../site-wallet/index.tsx";
import { useBackHandler } from "@gleam/ui/src/primitives/back-stack.tsx";
import { ActivityPanel } from "./ActivityPanel";
import { HomeHeader } from "./HomeHeader";
import { readPortfolioRange, readPortfolioScope, writePortfolioRange, writePortfolioScope } from "./portfolioPrefs";
import { buildDefaultTokenRows, orderbookHoldingsValue, pricedTokenIds, restoredCache, unavailableBalanceLabel, waiting } from "./tokenRows";
import { TokensPanel } from "./TokensPanel";
import { useRangeChanges } from "./useRangeChanges";
import { useTokenRowControls } from "./useTokenRowControls";

const TABS = ["tokens", "collectibles", "activity"] as const;

export type MainScreenTab = (typeof TABS)[number];

function tabClassName(active: boolean): string {
  return `rounded-md px-2.5 py-1 text-label phone:hit-target layered:rounded-none layered:px-0 layered:pb-2 layered:font-semibold ${
    active
      ? "bg-mist text-foreground layered:bg-transparent layered:shadow-[inset_0_-2px_0_var(--color-foreground)]"
      : "text-muted hover:text-foreground layered:text-faint"
  }`;
}

export interface MainScreenViewProps {
  runtime: RuntimePort;
  wallet: WalletSummary;
  onSend: () => void;
  onSendToken: (token: TokenBalance) => void;
  onSendTo?: (address: string, token: TokenBalance | null) => void;
  sheetContainer?: HTMLElement | null;
  onReceive: () => void;
  onOpenWalletSwitcher: () => void;
  onOpenSettings: () => void;
  onOpenPoints: () => void;
  onOpenInvites: MainScreenNoticeProps["onOpenInvites"];
  onOpenBrowser?: () => void;
  onUseGleamOnSite: SiteWalletCardProps["onUseGleam"];
  onOpenCollectible: (collectible: Collectible) => void;
  onAddToken: () => void;
  initialTokenEditing?: boolean;
  initialTab?: MainScreenTab;
  onTabChange?: (tab: MainScreenTab) => void;
}
export function MainScreenView({
  runtime,
  wallet,
  onSend,
  onSendToken,
  onSendTo,
  sheetContainer = null,
  onReceive,
  onOpenWalletSwitcher,
  onOpenSettings,
  onOpenPoints,
  onOpenInvites,
  onOpenBrowser,
  onUseGleamOnSite,
  onOpenCollectible,
  onAddToken,
  initialTokenEditing = false,
  initialTab = "tokens",
  onTabChange,
}: MainScreenViewProps) {
  const t = useT();
  const locale = useLocale();
  const [activeTab, setActiveTab] = useState<MainScreenTab>(initialTab);
  const [openedAt] = useState(Date.now);
  const [collectiblesOpened, setCollectiblesOpened] = useState(initialTab === "collectibles");
  const collectiblesQuery = useCollectibles(runtime, wallet.address, { enabled: collectiblesOpened });
  const referencesQuery = useReferences(runtime, wallet.address, { enabled: collectiblesOpened });
  const networkSettings = useNetworkSettings(runtime, collectiblesOpened);
  const [hiddenExpanded, setHiddenExpanded] = useState(initialTokenEditing);
  const {
    headerCollapsed,
    listDocked,
    summaryLingers,
    listSectionRef,
    headerRef,
    listDockOffsetRef,
    scrollListToDockedTop,
    returnHome,
  } = useListDock(() => {
    setActiveTab("tokens");
    setHiddenExpanded(false);
    onTabChange?.("tokens");
  });
  const controls = useTokenRowControls(runtime, wallet.address);
  const { confirmingIgnore, setConfirmingIgnore } = controls;
  const panelTrackRef = useRef<HTMLDivElement>(null);
  const balancesQuery = useBalances(runtime, wallet.address);
  const activityQuery = useActivity(runtime, wallet.address);
  useCollectiblesCatchUp(wallet.address, collectiblesQuery.data, activityQuery.data, activityQuery.dataUpdatedAt);
  const { settings: displaySettings, update: updateDisplaySettings } = useDisplaySettings(runtime);
  const currency = displaySettings?.currency;
  const headerStyle = displaySettings?.header ?? "full";
  const simpleRows = displaySettings?.tokenRows === "simple";
  const tokenLogos = displaySettings?.tokenLogos ?? true;
  const masked = displaySettings?.balancesHidden ?? false;
  const watchOnly = isWatchWalletMethod(wallet.method);
  const toggleMasked = () => void updateDisplaySettings({ balancesHidden: !masked });
  const tokenPricesQuery = useTokenPrices(runtime, currency);
  const orderbookPricesQuery = useOrderbookPrices(runtime, currency, pricedTokenIds(balancesQuery.data));
  const tokenPrices = tokenPricesQuery.data ? [...tokenPricesQuery.data, ...(orderbookPricesQuery.data ?? [])] : undefined;
  const hasLoadedOnce = balancesQuery.isSuccess || activityQuery.isSuccess;
  const loading = waiting(balancesQuery) || waiting(activityQuery);
  const [selectedRange, setSelectedRange] = useState<PortfolioHistoryRange>(readPortfolioRange);
  const selectRange = (range: PortfolioHistoryRange) => {
    setSelectedRange(range);
    writePortfolioRange(range);
  };
  const otherWalletsQuery = useOtherWallets(runtime, wallet.id);
  const hasOtherWallets = (otherWalletsQuery.data?.length ?? 0) > 0;
  const contactsQuery = useContacts(runtime);
  const nameFor = (address: string): string | undefined =>
    contactsQuery.data?.find((contact) => contact.address === address)?.name ??
    otherWalletsQuery.data?.find((other) => other.address === address)?.name;
  const [preferredScope, setPreferredScope] = useState<PortfolioScope>(readPortfolioScope);
  const portfolioScope: PortfolioScope = hasOtherWallets ? preferredScope : "wallet";
  const togglePortfolioScope = () => {
    const next: PortfolioScope = portfolioScope === "all" ? "wallet" : "all";
    setPreferredScope(next);
    writePortfolioScope(next);
  };
  const portfolioHistoryQuery = usePortfolioHistory(runtime, wallet.address, selectedRange, portfolioScope, currency, {
    enabled: !otherWalletsQuery.isPending,
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const pullState = usePullToRefresh({
    target: rootRef,
    onRefresh: () =>
      Promise.allSettled([
        balancesQuery.refetch(),
        activityQuery.refetch(),
        tokenPricesQuery.refetch(),
        portfolioHistoryQuery.refetch(),
        ...(collectiblesOpened ? [collectiblesQuery.refetch()] : []),
      ]),
  });

  const changeOf = useRangeChanges(runtime, selectedRange, currency, tokenPrices);
  const defaultTokenRows = buildDefaultTokenRows(t, locale, balancesQuery.data, tokenPrices, currency, changeOf);
  const tokensCached = restoredCache(balancesQuery, openedAt) || restoredCache(tokenPricesQuery, openedAt);
  const collectiblesCached = restoredCache(collectiblesQuery, openedAt);
  const activityCached = restoredCache(activityQuery, openedAt);
  const collectiblesFresh = useFreshAfterCache(collectiblesCached);
  const activityFresh = useFreshAfterCache(activityCached);
  const chartCached = tokensCached || restoredCache(portfolioHistoryQuery, openedAt);
  const portfolioHasSeries = (portfolioHistoryQuery.data?.series.length ?? 0) > 0;
  const history = portfolioHistoryQuery.data;
  const extraValue =
    portfolioScope === "wallet" && history !== undefined && history.series.length > 0
      ? orderbookHoldingsValue(balancesQuery.data, tokenPrices, currency)
      : 0;
  const chartSeries =
    history && extraValue > 0 ? history.series.map((point) => ({ ...point, value: point.value + extraValue })) : (history?.series ?? []);
  const chartFirst = chartSeries[0]?.value ?? 0;
  const chartLast = chartSeries[chartSeries.length - 1]?.value ?? 0;
  const chartChange = !history ? 0 : extraValue > 0 && chartSeries.length > 1 && chartFirst > 0 ? chartLast / chartFirst - 1 : history.change;
  const headlineRow =
    displaySettings?.headline === "AR" ? defaultTokenRows[0] : displaySettings?.headline === "AO" ? defaultTokenRows[1] : undefined;


  const showTab = (tab: MainScreenTab) => {
    setActiveTab(tab);
    if (tab === "collectibles") setCollectiblesOpened(true);
    onTabChange?.(tab);
  };

  const selectTab = (tab: MainScreenTab) => {
    showTab(tab);
    scrollListToDockedTop();
  };

  const peek = useTabSwipe({
    target: rootRef,
    track: panelTrackRef,
    scroller: listSectionRef,
    active: TABS.indexOf(activeTab),
    count: TABS.length,
    docked: listDocked,
    onPeek: (index) => {
      if (TABS[index] === "collectibles") setCollectiblesOpened(true);
    },
    onSelect: (index) => showTab(TABS[index]!),
    onOpen: scrollListToDockedTop,
  });
  const peekTab = peek ? TABS[peek.index] : undefined;

  const toggleHiddenExpanded = () => {
    setHiddenExpanded((prev) => !prev);
    scrollListToDockedTop();
  };

  // A restored tab means a detail screen was opened from the docked list. It comes back
  // docked instead of replaying the slide.
  useEffect(() => {
    if (initialTab !== "tokens") scrollListToDockedTop(true);
    else if (initialTokenEditing) scrollListToDockedTop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useBackHandler(
    confirmingIgnore.size > 0 ? () => setConfirmingIgnore(new Set()) : headerCollapsed ? returnHome : null,
  );

  const summary =
    (headerCollapsed || summaryLingers) && history && portfolioHasSeries
      ? {
          value: masked ? HIDDEN_AMOUNT : formatCurrencyValue(history.currentValue + extraValue, currency ?? "USD", locale),
          percent: formatPercent(chartChange, locale),
          change: chartChange,
          range: selectedRange,
        }
      : null;

  return (
    <div ref={rootRef} className="flex min-h-full flex-col overflow-x-clip">
      <LoadingBar active={pullState.refreshing} />

      <HomeHeader
        wallet={wallet}
        headerRef={headerRef}
        collapsed={headerCollapsed}
        summary={summary}
        returnHome={returnHome}
        onOpenWalletSwitcher={onOpenWalletSwitcher}
        onOpenSettings={onOpenSettings}
        onOpenBrowser={onOpenBrowser}
      />

      <PullToRefreshIndicator {...pullState} pull={pullState.refreshing ? 0 : pullState.pull} refreshing={false} />

      <SiteWalletCard runtime={runtime} onUseGleam={onUseGleamOnSite} />
      <MainScreenNotice runtime={runtime} wallet={wallet} onOpenInvites={onOpenInvites} />

      {/*
        Fades with opacity only, keeping the space reserved. The chart's fetch and range
        state stay alive underneath, so re-expanding never re-fetches or resets the range tab.
      */}
      <div className="transition-opacity duration-300 ease-out" style={{ opacity: headerCollapsed ? 0 : 1 }}>
        <div inert={headerCollapsed}>
          <div className="-mt-1 px-6 phone:mt-0 phone:px-5 phone:pb-1 phone:pt-1">
            <PortfolioChart
              points={chartSeries}
              currentValue={history ? history.currentValue + extraValue : 0}
              currency={currency ?? "USD"}
              change={chartChange}
              periodLabel={portfolioHistoryQuery.data?.periodLabel ?? ""}
              activeRange={selectedRange}
              onRangeChange={selectRange}
              scope={portfolioScope}
              onToggleScope={hasOtherWallets ? togglePortfolioScope : undefined}
              headline={
                headlineRow
                  ? headlineRow.amount === unavailableBalanceLabel(t)
                    ? { amount: t("mainScreen.unavailableTicker", { ticker: headlineRow.ticker }) }
                    : { amount: headlineRow.amount, unit: headlineRow.ticker, value: headlineRow.amountNumber }
                  : undefined
              }
              masked={masked}
              onToggleMasked={displaySettings ? toggleMasked : undefined}
              layout={headerStyle}
              chartClassName="layered:h-20"
              loading={!portfolioHasSeries}
              cached={chartCached}
              walletKey={wallet.id}
            />
          </div>

          <div className="px-6 pb-6 pt-3 phone:px-5 phone:pb-4 phone:pt-2">
            <Beam className={headerStyle === "minimal" ? "w-[72px]" : undefined} />
          </div>

          <div className="px-6 pb-5 phone:px-5 phone:pb-4">
            <SendReceiveActions
              onSend={onSend}
              onReceive={onReceive}
              sendDisabled={watchOnly}
              compact={headerStyle !== "full"}
            />
          </div>
        </div>
      </div>

      {/*
        When docked, this section leaves the page flow and floats fixed beneath the pinned
        header. It slides in using `transform`, not `top`, since the compositor can animate
        that without triggering layout. A same-sized placeholder below stops anything from
        jumping when it detaches. `--dock-offset` holds the distance still left to the resting
        position at the moment of detaching, so the slide starts from where the section
        already was instead of snapping. A fixed box ignores window scroll, so it scrolls
        internally instead. When undocked, it is exactly the docked height, so page scroll
        stops right at the dock point.
      */}
      {listDocked ? <div style={{ height: listSectionRef.current?.offsetHeight }} /> : null}
      <div
        ref={listSectionRef}
        className={`px-6 pb-6 phone:px-5 phone:pb-4 phone:[@media(max-height:700px)]:pb-2 ${
          listDocked
            ? "gleam-dock-in fixed inset-x-0 bottom-0 top-[calc(4rem+var(--inset-top))] z-20 mx-auto max-w-[var(--content-max)] overflow-y-auto bg-background"
            : // Clipped overflow stops a fling at any speed right at the dock point, instead of
              // carrying past it and snapping back.
              "h-[calc(100dvh-4rem-var(--inset-top)-var(--safe-bottom))] overflow-y-clip"
        } layered:rounded-t-[20px] layered:bg-surface layered:pt-2 gleam-frost-sheet`}
        style={listDocked ? ({ "--dock-offset": `${listDockOffsetRef.current}px` } as CSSProperties) : undefined}
      >
        <div
          role="tablist"
          data-drawer-handle
          aria-label={t("mainScreen.tabsLabel")}
          className="gleam-frost-bar sticky top-0 z-10 flex items-center gap-1 bg-background pb-2.5 pt-1 phone:-mx-2.5 phone:pb-1 phone:pt-1 layered:gap-5 layered:bg-surface layered:px-3.5 phone:layered:mx-0 phone:layered:px-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "tokens"}
            onClick={() => selectTab("tokens")}
            className={tabClassName(activeTab === "tokens")}
          >
            {t("mainScreen.tabTokens")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "collectibles"}
            onClick={() => selectTab("collectibles")}
            className={tabClassName(activeTab === "collectibles")}
          >
            {t("mainScreen.tabCollectibles")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "activity"}
            onClick={() => selectTab("activity")}
            className={tabClassName(activeTab === "activity")}
          >
            {t("mainScreen.tabActivity")}
          </button>
        </div>

        <div className="phone:-mx-5 phone:overflow-x-clip phone:px-5">
          <div ref={panelTrackRef} className="relative">
            {TABS.filter((tab) => tab === activeTab || tab === peekTab).map((tab) => (
              <div
                key={tab}
                inert={tab !== activeTab}
                className={tab === activeTab ? undefined : "absolute inset-x-0"}
                style={
                  tab === activeTab || !peek
                    ? undefined
                    : { top: peek.top, transform: `translateX(calc(${Math.sign(TABS.indexOf(tab) - TABS.indexOf(activeTab))} * (100% + ${PANEL_GAP_PX}px)))` }
                }
              >
              {tab === "tokens" ? (
                <TokensPanel
                  runtime={runtime}
                  wallet={wallet}
                  showSkeleton={loading && !hasLoadedOnce}
                  balances={balancesQuery.data}
                  balancesWaiting={waiting(balancesQuery)}
                  defaultTokenRows={defaultTokenRows}
                  tokenPrices={tokenPrices}
                  changeOf={changeOf}
                  currency={currency}
                  masked={masked}
                  simpleRows={simpleRows}
                  tokenLogos={tokenLogos}
                  watchOnly={watchOnly}
                  tokensCached={tokensCached}
                  controls={controls}
                  hiddenExpanded={hiddenExpanded}
                  setHiddenExpanded={setHiddenExpanded}
                  toggleHiddenExpanded={toggleHiddenExpanded}
                  listDocked={listDocked}
                  onSend={onSend}
                  onSendToken={onSendToken}
                  onOpenPoints={onOpenPoints}
                  onAddToken={onAddToken}
                />
              ) : tab === "collectibles" ? (
                <div
                  className={`min-h-60 pt-3.5 phone:min-h-0 phone:pt-1 ${collectiblesFresh ? "gleam-fresh" : ""}`}
                >
                  <CollectiblesGallery
                    items={collectiblesQuery.data}
                    references={referencesQuery.data}
                    loading={waiting(collectiblesQuery)}
                    previewSource={{ address: wallet.address, gatewayUrl: networkSettings.data?.gatewayUrl }}
                    onOpen={onOpenCollectible}
                  />
                </div>
              ) : (
                <ActivityPanel
                  runtime={runtime}
                  wallet={wallet}
                  showSkeleton={loading && !hasLoadedOnce}
                  fresh={activityFresh}
                  activity={activityQuery.data}
                  tokenBalances={balancesQuery.data?.tokenBalances}
                  nameFor={nameFor}
                  sheetContainer={sheetContainer}
                  onSendTo={onSendTo}
                />
              )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
