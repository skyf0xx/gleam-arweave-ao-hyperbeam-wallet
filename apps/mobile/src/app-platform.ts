import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import type { AppPlatform } from "@gleam/app/src/app-platform/types.ts";
import { DappView } from "@gleam/dapp-view";
import providerScript from "virtual:gleam-provider-script";
import { version } from "../package.json";
import { onAppAway } from "./adapters/app-away";
import { createLinkNotices, listenForAppLinks } from "./adapters/app-links";
import { createBrowseLinks } from "./adapters/browse-link";
import { createApprovalSheet, serveApprovalSheet } from "./adapters/approval-sheet";
import { createBackButton } from "./adapters/back-button";
import { createBiometricUnlock } from "./adapters/biometric-unlock";
import { createConnectivity } from "./adapters/connectivity";
import { serveCloudFile } from "./adapters/cloud-file-channel";
import { createAndroidGoogleDriveFile } from "./adapters/cloud-file-google";
import { createICloudFile } from "./adapters/cloud-file-icloud";
import { AirgapConnect, KeystoneConnect, KeystonePanel } from "./adapters/keystone";
import { createQrScanner } from "./adapters/qr-scanner";
import { createMobileQueryCache } from "./adapters/query-cache";
import { createSecureScreen } from "./adapters/secure-screen";
import { createStoreReview } from "./adapters/store-review";
import { createDappBridge, serveDappTabs } from "./adapters/dapp-bridge";
import { createDappBrowser } from "./adapters/dapp-browser";
import { guardLock } from "./adapters/lock-guard";
import { createOverlayGuard } from "./adapters/overlay-guard";
import { createCapacitorFileSaver, serveFileSaver, sweepCapacitorExports } from "./adapters/file-saver";
import { createWorkerRuntimePort } from "./adapters/runtime-port";
import { createSqliteStore, openCapacitorDb, serveSqliteStore } from "./adapters/sqlite-store";
import { airgapSigner } from "./adapters/airgap-signer";
import { createCameraPermission } from "./adapters/camera-permission";

export interface MobileAppPlatformOptions {
  /**
   * An invite link changed what the Founding gate shows. The gate reads its
   * state once, so the shell remounts the app to show the new verdict.
   */
  onInviteGateChanged: () => void;
}

/** The phone's `AppPlatform`. */
export async function createMobileAppPlatform({ onInviteGateChanged }: MobileAppPlatformOptions): Promise<AppPlatform> {
  // `import.meta.env.DEV` has to stay a bare literal in this condition so the
  // bundler folds it to `false` and drops the preview chunk from production
  // builds; an on-device build then can't reach in-memory storage. The native
  // check keeps `vite dev` inside a Capacitor shell on the real adapters.
  const preview =
    import.meta.env.DEV && !Capacitor.isNativePlatform()
      ? (await import("./preview")).createPreviewPorts()
      : undefined;
  // The app has one long-lived surface, so state that must outlive a
  // closed popup in the extension only needs to outlive a re-render here.
  const ephemeral = new Map<string, unknown>();
  const worker = new Worker(new URL("./worker/index.ts", import.meta.url), {
    type: "module",
    // The worker can't reach Capacitor, so its name carries the platform.
    name: Capacitor.getPlatform(),
  });
  serveSqliteStore(worker, preview?.store ?? createSqliteStore(openCapacitorDb));
  if (!preview) void sweepCapacitorExports();
  serveFileSaver(worker, preview?.fileSaver ?? createCapacitorFileSaver());
  // Google isn't offered on iOS (VAULT_BACKUP.md, Shells). The worker asks
  // for the file only on these two, by the same platform name.
  const cloudBackup = ({ ios: "icloud", android: "google" } as const)[Capacitor.getPlatform() as "ios" | "android"] ?? null;
  if (cloudBackup) serveCloudFile(worker, cloudBackup === "icloud" ? createICloudFile() : createAndroidGoogleDriveFile());
  const workerRuntime = createWorkerRuntimePort(worker);
  const dapps = createDappBridge({ plugin: DappView, runtime: workerRuntime, providerScript });
  const dappBrowser = preview?.dappBrowser ?? createDappBrowser({ bridge: dapps, plugin: DappView });
  serveDappTabs(worker, dapps.tabs);
  // The browser preview has no native dApp view to listen to.
  dapps.listening.catch(() => undefined);
  const approvalSheet = createApprovalSheet();
  serveApprovalSheet(worker, approvalSheet);
  // Another app's overlay can't pass taps through to Approve while the
  // sheet is up, or to Sign while the Airgap review is.
  const overlayGuard = !preview && Capacitor.getPlatform() === "android" ? createOverlayGuard() : null;
  let sheetUp = false;
  let airgapHolds = 0;
  const applyGuard = () => overlayGuard?.setGuarded(sheetUp || airgapHolds > 0);
  approvalSheet.subscribe((requestId) => {
    sheetUp = requestId !== null;
    dappBrowser.setSheetUp(sheetUp).catch(() => undefined);
    applyGuard();
  });
  const guardTaps = overlayGuard
    ? (onBlocked: () => void) => {
        airgapHolds += 1;
        applyGuard();
        const stopListening = overlayGuard.onTouchBlocked(onBlocked);
        return () => {
          airgapHolds -= 1;
          applyGuard();
          stopListening();
        };
      }
    : undefined;
  const runtime = guardLock(
    workerRuntime,
    () => {
      approvalSheet.dismissAll();
      dapps.close().catch(() => undefined);
    },
    () => {
      approvalSheet.dismissAll();
      // Closes through the bridge first, then wipes cookies and storage.
      dappBrowser.clearSiteData().catch(() => undefined);
    },
  );
  // A request left up while the app is away would still be there on return,
  // so it's rejected instead.
  onAppAway(() => approvalSheet.dismissAll());
  // Set `VITE_FOUNDING_GATE=false` for the Phase 2 build; it's on otherwise.
  const foundingGate = import.meta.env.VITE_FOUNDING_GATE !== "false";
  const browseLinks = createBrowseLinks();
  listenForAppLinks(
    workerRuntime.openLink,
    () => {
      if (foundingGate) onInviteGateChanged();
    },
    (page) => browseLinks.open(page),
  );
  // The worker's intervals stop while the app is in the background; this
  // runs the ones that came due, auto-lock among them.
  void App.addListener("resume", () => {
    runtime.resume().catch((error: unknown) => console.error("Couldn't resume the runtime.", error));
  });
  return {
    runtime,
    buildInfo: { version, foundingGate },
    capabilities: {
      passkey: false,
      biometrics: preview?.capabilities.biometrics ?? true,
      hardwareWallets: { ledger: false, keystone: true },
      dappBrowser: true,
      qrScanner: preview?.capabilities.qrScanner ?? true,
      hostPermissions: false,
      lockOnSystemLock: false,
      cloudBackup,
      airgapMode: true,
      priceTicker: false,
    },
    hostPermissions: { contains: async () => true, request: async () => true },
    ephemeralState: {
      get: async (key) => ephemeral.get(key),
      set: async (key, value) => {
        ephemeral.set(key, value);
      },
      remove: async (key) => {
        ephemeral.delete(key);
      },
    },
    queryCache: createMobileQueryCache(),
    unlock: {
      passkeyMode: "inline",
      openPasskeyWindow: async () => {
        throw new Error("Passkeys aren't available in the app.");
      },
    },
    biometrics: preview?.biometrics ?? createBiometricUnlock(),
    qrScanner: preview?.qrScanner ?? createQrScanner(),
    storeReview: preview?.storeReview ?? createStoreReview(),
    dappBrowser,
    browseLinks,
    backButton: createBackButton(),
    approvalSheet: overlayGuard ? { ...approvalSheet, onTouchBlocked: overlayGuard.onTouchBlocked } : approvalSheet,
    ...(preview ? {} : { secureScreen: createSecureScreen(), connectivity: createConnectivity(), cameraPermission: createCameraPermission() }),
    airgapSigner: guardTaps ? { ...airgapSigner, guardTaps } : airgapSigner,
    notices: createLinkNotices(worker),
    activeSite: { subscribe: dapps.subscribe },
    downloads: { requestPermission: async () => true },
    hardwareWallets: {
      openConnectPage: async () => {
        throw new Error("Ledger isn't available in the app.");
      },
      connectViews: { keystone: KeystoneConnect, airgap: AirgapConnect },
      signPanels: { keystone: KeystonePanel },
    },
  };
}
