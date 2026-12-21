import type { ComponentType, ReactElement } from "react";
import type { BackupProvider, HardwareWalletMethod, RuntimePort, ScannedAirgapRequest, WalletSummary } from "@gleam/core";
import type { DeviceSignPanels } from "../approval/device-panels";

/**
 * What the screens need from the shell they run in. Screens branch on
 * `capabilities`, never on which shell mounted them, and reach the host
 * only through these ports.
 */
export type HardwareWalletCapabilities = Record<HardwareWalletMethod, boolean>;

export interface AppCapabilities {
  passkey: boolean;
  biometrics: boolean;
  /** Which hardware wallets the shell can reach. `hardwareChoices` lists what they offer. */
  hardwareWallets: HardwareWalletCapabilities;
  dappBrowser: boolean;
  /** The camera can read a QR code into a field. */
  qrScanner: boolean;
  /** Origins are granted at runtime. A network URL needs a grant before it can be used. */
  hostPermissions: boolean;
  /** The wallet locks when the OS session does (the extension listens for the computer locking). */
  lockOnSystemLock: boolean;
  /** The cloud account the shell can keep a vault backup in, or null when it has none. */
  cloudBackup: BackupProvider | null;
  /** The device can work as an offline signer (Airgap mode). */
  airgapMode: boolean;
  /** The shell can show a price on its icon (the extension's toolbar badge). */
  priceTicker: boolean;
}

export interface HostPermissionsPort {
  contains(origins: readonly string[]): Promise<boolean>;
  request(origins: readonly string[]): Promise<boolean>;
}

/** Short-lived UI state that must survive the surface being closed and reopened. */
export interface EphemeralStatePort {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

/**
 * Query results kept on the device. A reopened surface shows the last
 * known balances right away instead of skeletons. Values are opaque
 * strings the app writes and reads back. They are stored unencrypted, so
 * only data already public on chain, or as harmless as the local
 * activity log, may go here.
 */
export interface QueryCachePort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
    keys(): Promise<string[]>;
  clear(): Promise<void>;
}

export type PasskeyWindowMode = "setup" | "unlock";

export interface UnlockPort {
  /**
   * `window` hands the passkey ceremony to its own window, for a surface
   * that closes when the browser's prompt takes focus. `inline` runs it
   * in the surface itself.
   */
  passkeyMode: "inline" | "window";
  openPasskeyWindow(mode: PasskeyWindowMode): Promise<void>;
}

/** What the device calls its biometric check, for the copy that names it. */
export type BiometryKind = "faceId" | "touchId" | "fingerprint" | "face" | "iris" | "biometrics";

export type BiometricAvailability =
  | { available: true; kind: BiometryKind }
  | { available: false; reason: "not-enrolled" | "no-passcode" | "unavailable" };

/**
 * Biometric unlock keeps the vault password in the device's secure
 * storage. The OS releases it only after a biometric check, and the app
 * then unlocks with that password exactly as if it were typed. A failed
 * call rejects with a `BiometricError`.
 */
export interface BiometricUnlockPort {
  availability(): Promise<BiometricAvailability>;
  /** Whether a password is stored. Asks the OS without a prompt. */
  isEnrolled(): Promise<boolean>;
  /** Stores `password` behind the biometrics enrolled now. Replaces any earlier one. */
  enrol(password: string): Promise<void>;
  /** Shows the OS prompt and resolves the password it released. */
  readPassword(): Promise<string>;
  remove(): Promise<void>;
}

/**
 * Opens the device's scanner and resolves the text of the first QR code it
 * reads, or `null` if the user backs out. A failed scan rejects with a
 * `QrScanError`. The text is untrusted: callers validate it as if the
 * user had typed it.
 */
export interface QrScannerPort {
  scan(): Promise<string | null>;
}

export interface ActiveSitePort {
  subscribe(onChange: () => void): () => void;
}

export interface DownloadsPort {
  /** Must be called from a click: browsers only show the prompt for a user gesture. */
  requestPermission(): Promise<boolean>;
}

export interface HardwareConnectViewProps {
  runtime: RuntimePort;
  onConnected(wallet: WalletSummary): void;
}

/** Pairs a device and adds its account, drawn inside one of the app's own screens. */
export type HardwareConnectView = (props: HardwareConnectViewProps) => ReactElement;

/**
 * What a connect page pairs: a hardware wallet, or `airgap` for a phone
 * in Airgap mode. The phone pairs through the Keystone flow, with its
 * own copy.
 */
export type ConnectTarget = HardwareWalletMethod | "airgap";

export interface HardwareWalletsPort {
  openConnectPage(target: ConnectTarget): Promise<void>;
  /**
   * Devices the app's own surface can reach, connected from a screen in the
   * app instead of through `openConnectPage`.
   */
  connectViews: Partial<Record<ConnectTarget, HardwareConnectView>>;
  /**
   * The panels that talk to a device while a request awaits it, or `null`
   * where the surface can't reach the camera or WebHID.
   */
  signPanels: DeviceSignPanels | null;
}

/**
 * Asks for a store review. The extension opens its store's reviews page.
 * The phone asks the OS for its in-app prompt instead, which the store
 * may decline to show, and which never reports back. A caller never
 * assumes a review happened.
 */
export interface StoreReviewPort {
  /** Whether `request` opens a page outside the app, for copy that marks the link. */
  opensPage: boolean;
  /** Must be called from a click: the extension opens a tab. Failures are the caller's to ignore. */
  request(): Promise<void>;
}

/**
 * The system back press (Android's back button or gesture). `handler`
 * returns whether the app used the press. When it didn't, the shell does
 * what the OS would do, such as minimising the phone. The press is never
 * swallowed silently. A shell with no back press omits this port.
 */
export interface BackButtonPort {
  subscribe(handler: () => boolean): () => void;
}

/**
 * Where the shell shows an approval request: a sheet over the current
 * screen, for a host with one surface instead of an approval window per
 * request. The shell decides which request is up next; the app draws it.
 */
export interface ApprovalSheetPort {
  subscribe(onChange: (requestId: string | null) => void): () => void;
  /** The user closed the sheet for `requestId` themselves. This rejects the request. */
  dismissed(requestId: string): void;
  /**
   * Calls `listener` when the host dropped a tap on the sheet because
   * another app's window covered it. Omitted where the host can't tell.
   */
  onTouchBlocked?(listener: () => void): () => void;
}

/**
 * Sentences the host wants shown for something that happened outside the
 * app's own screens, such as a link that was opened and did nothing.
 */
export interface NoticePort {
  subscribe(onNotice: (message: string) => void): () => void;
}

/**
 * Moves the wallet between the browser's popup and its side panel. The
 * surface the call came from closes once the other one is open.
 */
export interface SidePanelPort {
  docked: boolean;
  /** Must be called from a click: the browser opens either surface only for a user gesture. */
  toggle(): Promise<void>;
}

/** A rectangle in the app's CSS pixels, as `getBoundingClientRect()` reports it. */
export interface DappBrowserFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type DappBrowserEvent =
  | { kind: "navigation"; url: string; canGoBack: boolean; loading: boolean; title?: string }
  | { kind: "loadError"; url: string; message: string };

/**
 * The page view the browser screen draws its chrome around. The host
 * puts the page at `frame` above the app. The screen passes the
 * rectangle of its placeholder again whenever it moves. `open` replaces
 * any page already open. `close` always ends it and tells the runtime
 * the tab closed. Reached only when `capabilities.dappBrowser` is on.
 */
export interface DappBrowserPort {
  open(options: { url: string; frame: DappBrowserFrame }): Promise<void>;
  close(): Promise<void>;
  goBack(): Promise<void>;
  reload(): Promise<void>;
  setFrame(frame: DappBrowserFrame): Promise<void>;
  setHidden(hidden: boolean): Promise<void>;
  clearSiteData(): Promise<void>;
  pageIcon(): Promise<{ origin: string; dataUrl: string } | null>;
  subscribe(listener: (event: DappBrowserEvent) => void): () => void;
}

/** dApp pages a link from outside the app asked to open in the browser screen. */
export interface BrowseLinkPort {
  subscribe(onOpen: (url: string) => void): () => void;
}

/**
 * Keeps what's on screen out of screenshots and the app switcher while a
 * screen shows a secret. `protect` returns a function that releases it.
 * Protection stays on until every holder has released it.
 */
export interface SecureScreenPort {
  protect(): () => void;
}

/**
 * What the OS reports about the device's network connection. It reads OS
 * state only and never makes a request.
 */
export interface ConnectivityPort {
  subscribe(onChange: (online: boolean) => void): () => void;
}

/** What the OS lets the app do with the camera. */
export type CameraPermission = "granted" | "prompt" | "denied";

/**
 * The OS camera permission, for a screen that explains it before the
 * camera opens. A screen that opens the camera without asking first
 * still gets the OS prompt.
 */
export interface CameraPermissionPort {
  status(): Promise<CameraPermission>;
  request(): Promise<CameraPermission>;
  openSettings(): Promise<void>;
}

/**
 * - `unreadable`: the QR didn't decode, or its frames didn't fit together.
 * - `unsupported`: a complete QR, but not a sign request this phone reads.
 */
export type AirgapScanError = "unreadable" | "unsupported" | "camera-denied" | "camera-unavailable";

export interface AirgapRequestScannerProps {
  progressLabel: (parts: { received: number; total: number }) => string;
  onRequest: (request: ScannedAirgapRequest) => void;
  onError: (error: AirgapScanError) => void;
}

export interface AirgapQrProps {
  label: string;
  frameLabel: (frame: { index: number; total: number }) => string;
}

/**
 * The QR side of Airgap mode, in the Keystone format a browser already
 * pairs and signs with. The shell provides it so the app stays free of the
 * QR libraries.
 */
export interface AirgapSignerPort {
  /** The camera, reading an `arweave-sign-request`. Remount it to scan again. */
  RequestScanner: ComponentType<AirgapRequestScannerProps>;
  /** The account as the `arweave-crypto-account` QR a browser pairs from. */
  PairingQr: ComponentType<AirgapQrProps & { publicKey: string }>;
  /** A base64url signature as the `arweave-signature` QR answering `requestId`. */
  SignatureQr: ComponentType<AirgapQrProps & { signature: string; requestId: string | null }>;
  /**
   * Drops taps that pass through another app's window until the returned
   * function runs, and calls `onBlocked` for each one dropped. Android only.
   */
  guardTaps?(onBlocked: () => void): () => void;
}

export interface AppPlatform {
  runtime: RuntimePort;
  buildInfo: {
    version: string;
    foundingGate: boolean;
  };
  capabilities: AppCapabilities;
  hostPermissions: HostPermissionsPort;
  ephemeralState: EphemeralStatePort;
  queryCache: QueryCachePort;
  unlock: UnlockPort;
  biometrics: BiometricUnlockPort;
  qrScanner: QrScannerPort;
  activeSite: ActiveSitePort;
  downloads: DownloadsPort;
  hardwareWallets: HardwareWalletsPort;
  storeReview: StoreReviewPort;
  dappBrowser: DappBrowserPort;
  /** Omitted where no link from outside the app can open a dApp. */
  browseLinks?: BrowseLinkPort;
  /** Omitted where the host has no system back press. */
  backButton?: BackButtonPort;
  /** Omitted where each approval gets its own window. */
  approvalSheet?: ApprovalSheetPort;
  /** Omitted where the host has nothing to say outside the app's screens. */
  notices?: NoticePort;
  /** Omitted where the host has no side panel. */
  sidePanel?: SidePanelPort;
  /** Omitted where the host can't keep a screen out of captures. */
  secureScreen?: SecureScreenPort;
  /** Omitted where the host has no Airgap mode. */
  connectivity?: ConnectivityPort;
  /** Omitted where the host has no Airgap mode. */
  airgapSigner?: AirgapSignerPort;
  /** Omitted where the host has no Airgap mode. */
  cameraPermission?: CameraPermissionPort;
}
