import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Toast } from "@gleam/ui/src/primitives/toast.tsx";
import { BackStackContext, createBackStack } from "@gleam/ui/src/primitives/back-stack.tsx";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vaultHasPassword, type RuntimePort, type ThemeSettings, type WalletState, type WalletSummary } from "@gleam/core";
import { GatedOnboarding } from "./screens/onboarding/index.tsx";
import { UnlockView } from "./screens/unlock/index.tsx";
import { TermsGate } from "./screens/terms/index.tsx";
import {
  AddressIdentityProvider,
  loadAddressIdentityKey,
  makeAddressIdentity,
  NO_ADDRESS_IDENTITY_KEY,
  type AddressIdentityKey,
} from "./address-identity";
import { type MainScreenTab } from "./screens/main-screen/index.tsx";
import { useT } from "./i18n";
import { LocalizedRoot } from "./i18n/LocalizedRoot";
import { usePlatform } from "./app-platform/context";
import { ApprovalSheet } from "./approval/ApprovalSheet";
import { QueryCachePersistence } from "./query-cache/persistence";
import { forgetQueryCache, sweepQueryCache } from "./query-cache/sweep";
import { errorText } from "./i18n/errors";
import { applyStoredTheme, Sky, ThemeContext, themeAttribute } from "./theme";
import { releasePointerFocusOnBlur } from "./pointer-focus";
import { resolveActiveWallet, resolveTopView, type MainSubView, type TopView } from "./app-views";
import { SubViewContent } from "./SubViewContent";
import { useLockWatch } from "./lock-watch";

// The one shared shell mounted from the popup and the side panel. The
// approval window mounts `ApprovalRoot` instead, with its own state machine.
//
// Send, receive and activity are not top-level views. They are a nested
// view switch one level down, inside the main screen only, the same way
// onboarding has its own internal step switch.
//
// Re-reads `getState` after onboarding or unlock finishes instead of
// trusting what the finishing screen assumed. That keeps this component
// in sync with the same read every other consumer uses.
export type AppLayout = "popup" | "sidepanel" | "phone";

export interface AppProps {
  layout: AppLayout;
  runtime?: RuntimePort;
}

// One `QueryClient` per extension document. Module-scoped so remounts in
// the same document share a cache instead of each making a new one.
//
// Every query and mutation here just sends a message to the local
// runtime, which does its own network calls. React Query's default
// "online" mode would pause them all when the OS reports offline, which
// breaks Airgap mode.
const queryClient = new QueryClient({
  defaultOptions: { queries: { networkMode: "always" }, mutations: { networkMode: "always" } },
});

const NOTICE_MS = 6000;

function App(props: AppProps) {
  return (
    <LocalizedRoot>
      <AppContent {...props} />
    </LocalizedRoot>
  );
}

function AppContent({ layout, runtime: runtimeProp }: AppProps) {
  const platform = usePlatform();
  const t = useT();
  const runtime = runtimeProp ?? platform.runtime;
  const [view, setView] = useState<TopView>("loading");
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [wallets, setWallets] = useState<WalletSummary[]>([]);
  const [subView, setSubView] = useState<MainSubView>({ kind: "home" });
  const [homeTab, setHomeTab] = useState<MainScreenTab>("tokens");
  const [initError, setInitError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeSettings["theme"]>("light");
  const [identityKey, setIdentityKey] = useState<AddressIdentityKey>(NO_ADDRESS_IDENTITY_KEY);
  const [termsAccepted, setTermsAccepted] = useState<boolean | null>(null);
  const [backStack] = useState(createBackStack);
  const [layoutRoot, setLayoutRoot] = useState<HTMLDivElement | null>(null);

  // Scrolls back to the top when leaving the home screen. Otherwise a
  // screen opened from far down the home screen (Points is below the
  // tokens) would start at that scroll position.
  useLayoutEffect(() => {
    if (subView.kind !== "home") window.scrollTo?.(0, 0);
  }, [subView.kind]);

  // A browse link waits here while the wallet is locked or still loading.
  // It opens once the main screen is up.
  const [browseLink, setBrowseLink] = useState<{ url: string; id: number } | null>(null);
  const browseLinkCount = useRef(0);
  const subscribeBrowseLinks = platform.capabilities.dappBrowser ? platform.browseLinks?.subscribe : undefined;
  useEffect(() => subscribeBrowseLinks?.((url) => setBrowseLink({ url, id: ++browseLinkCount.current })), [subscribeBrowseLinks]);
  useEffect(() => {
    if (browseLink === null || view !== "main-screen") return;
    setSubView({ kind: "browser", url: browseLink.url, linkId: browseLink.id });
    setBrowseLink(null);
  }, [browseLink, view]);

  const [notice, setNotice] = useState<string | null>(null);
  const subscribeNotices = platform.notices?.subscribe;
  useEffect(() => subscribeNotices?.(setNotice), [subscribeNotices]);
  useEffect(() => releasePointerFocusOnBlur(), []);
  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // Every back arrow and overlay registers with this stack. A system back
  // press then undoes what tapping Back would. If nothing handles it, the
  // shell minimises instead.
  const subscribeBack = platform.backButton?.subscribe;
  useEffect(() => subscribeBack?.(() => backStack.handle()), [subscribeBack, backStack]);

  const refresh = async (runtime: RuntimePort) => {
    const state = await runtime.send<void, WalletState>({ type: "getState", payload: undefined });
    const top = resolveTopView(state);
    setView(top);
    if (top !== "main-screen") setSubView((current) => (current.kind === "browser" ? { kind: "home" } : current));
    setWallet(resolveActiveWallet(state));
    setWallets(state.wallets);
  };

  useLockWatch(runtime, view === "main-screen", () => void refresh(runtime));

  // MV3 has no way to read the theme before the first paint. This waits
  // for it in the same init gate as `getState` instead of showing the
  // wrong theme first.
  const applyTheme = (runtime: RuntimePort) => applyStoredTheme(runtime, setTheme);

  useEffect(() => {
    let cancelled = false;
    // Covers a caller that mounts `App` without ever unmounting it, such
    // as a test that renders and asserts right away with no cleanup.
    const isEnvironmentLive = () => cancelled === false && typeof document !== "undefined";

    async function init() {
      try {
        await Promise.all([
          refresh(runtime),
          applyTheme(runtime),
          loadAddressIdentityKey(runtime).then(setIdentityKey),
          // Only an explicit `false` shows the terms gate. A stubbed runtime that answers nothing skips it.
          runtime.send<void, boolean>({ type: "getTermsAccepted", payload: undefined }).then((accepted) => setTermsAccepted(accepted !== false)),
        ]);
      } catch (error) {
        if (!isEnvironmentLive()) return;
        setInitError(errorText(error));
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
    // Runs once on mount, even if `runtimeProp` changes identity later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A stored biometric password outlives the vault it unlocked once the
  // last keyfile wallet is removed. This drops it instead of keeping it.
  const vaultWithoutPassword = view !== "loading" && initError === null && !vaultHasPassword(wallets);
  useEffect(() => {
    if (!vaultWithoutPassword || !platform.capabilities.biometrics) return;
    platform.biometrics.remove().catch((error: unknown) => console.error("Couldn't remove the biometric unlock.", error));
  }, [vaultWithoutPassword, platform]);

  // Sweeps every stored cache whose wallet is gone, once the wallet list
  // loads. Runs after the persistence for a removed active wallet has
  // unmounted, so its own pending save can't write the cache back.
  const knownWalletsRef = useRef<WalletSummary[]>([]);
  useEffect(() => {
    if (view === "loading" || initError !== null) return;
    const current = new Set(wallets.map((candidate) => candidate.id));
    for (const known of knownWalletsRef.current) {
      if (!current.has(known.id) && !wallets.some((candidate) => candidate.address === known.address)) {
        queryClient.removeQueries({ queryKey: [known.address] });
      }
    }
    knownWalletsRef.current = wallets;
    void sweepQueryCache(platform.queryCache, current);
  }, [view, initError, wallets, platform]);

  const addressIdentity = useMemo(
    () => makeAddressIdentity(identityKey, () => void loadAddressIdentityKey(runtime).then(setIdentityKey)),
    [identityKey, runtime],
  );

  const themeContext = useMemo(() => ({ theme, setTheme }), [theme]);

  let content: ReactNode;

  if (initError) {
    content = <div className="p-4 text-body text-muted">{t("app.initError", { error: initError })}</div>;
  } else if (view === "loading" || termsAccepted === null) {
    content = <div className="p-4 text-body text-muted">{t("app.loading")}</div>;
  } else if (!termsAccepted) {
    content = <TermsGate runtime={runtime} onAccepted={() => setTermsAccepted(true)} />;
  } else if (view === "onboarding") {
    content = <GatedOnboarding
        runtime={runtime}
        onComplete={() => void refresh(runtime)}
        gateEnabled={platform.buildInfo.foundingGate}
      />;
  } else if (view === "unlock") {
    content = (
      <UnlockView
        runtime={runtime}
        onUnlocked={() => void refresh(runtime)}
        onResetComplete={() => {
          queryClient.clear();
          void forgetQueryCache(platform.queryCache.clear());
          void refresh(runtime);
        }}
      />
    );
  } else if (!wallet) {
    content = <div className="p-4 text-body text-muted">{t("app.noActiveWallet")}</div>;
  } else {
    content = (
      <SubViewContent
        subView={subView}
        setSubView={setSubView}
        runtime={runtime}
        wallet={wallet}
        wallets={wallets}
        setWallets={setWallets}
        refresh={refresh}
        layoutRoot={layoutRoot}
        homeTab={homeTab}
        setHomeTab={setHomeTab}
      />
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <BackStackContext.Provider value={backStack}>
      <AddressIdentityProvider value={addressIdentity}>
      <ThemeContext.Provider value={themeContext}>
        <div
          ref={setLayoutRoot}
          data-layout={layout}
          data-theme={themeAttribute(theme)}
          className="min-h-full bg-background text-foreground silica:isolate"
        >
          {theme === "silica" ? <Sky /> : null}
          {view === "main-screen" && wallet && !initError ? (
            <QueryCachePersistence
              key={wallet.id}
              client={queryClient}
              port={platform.queryCache}
              walletId={wallet.id}
              address={wallet.address}
              buster={platform.buildInfo.version}
            >
              {content}
            </QueryCachePersistence>
          ) : (
            content
          )}
          {notice !== null ? <Toast message={notice} multiline className="fixed bottom-[calc(0.875rem+var(--safe-bottom))] z-40" /> : null}
          {platform.approvalSheet ? <ApprovalSheet port={platform.approvalSheet} container={layoutRoot} /> : null}
        </div>
      </ThemeContext.Provider>
      </AddressIdentityProvider>
      </BackStackContext.Provider>
    </QueryClientProvider>
  );
}

export default App;
