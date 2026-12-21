import { createOtherWalletDedup, PROVIDER_SURFACE_METHODS } from "@gleam/messaging/src/page-protocol.ts";
import { installPermawebSlot, isWalletLike, type WalletLike } from "./permaweb-slot";
import { GleamProvider } from "./provider";
import type { ProviderTransport } from "./transport";

type WalletWindow = { arweaveWallet?: unknown };

/**
 * The content script answers "not Gleam" straight away when it can't reach
 * the background. This timeout only covers a reply that never comes. It
 * is long enough for a service worker's cold start.
 */
const SITE_MODE_WAIT_MS = 5_000;
/**
 * Extensions inject a `<script src>` with `async = false`. That script
 * can run after DOMContentLoaded on a short page. Until then, a call
 * made with no other wallet in sight waits instead of going to Gleam.
 */
const OTHER_WALLET_SETTLE_MS = 150;
const ROUTER_MARK = Symbol.for("gleam.arweaveWalletRouter");

function isRouter(value: unknown): boolean {
  try {
    return isWalletLike(value) && value[ROUTER_MARK] === true;
  } catch {
    return false;
  }
}

function claimSlot(router: unknown, onAssign: (value: unknown) => void): boolean {
  try {
    Object.defineProperty(window, "arweaveWallet", {
      get: () => router,
      // A wallet that installs by plain assignment is captured, not dropped.
      // Its strict-mode script doesn't throw either.
      set: onAssign,
      configurable: true,
      enumerable: true,
    });
    return true;
  } catch {
    return false;
  }
}

export interface InstallProviderOptions {
  transport: ProviderTransport;
  walletVersion: string;
  /**
   * The `walletName` `window.arweaveWallet` gives while Gleam answers it,
   * in place of "Gleam" when no other wallet is on the page. The app's
   * own browser, where no other wallet can exist, passes Wander's name
   * ("ArConnect") so a site's Wander button reaches Gleam instead.
   * `window.gleam` always says "Gleam".
   */
  arweaveWalletName?: string;
}

/**
 * Installs Gleam in the page: `window.arweaveWallet`, `window.gleam` and
 * `window.permawebConnect`.
 *
 * The `window.arweaveWallet` slot holds a router rather than Gleam
 * directly. When another wallet extension (Wander, PermawebOS) is on the
 * page, the router forwards each call to that wallet, unless the user
 * chose Gleam for the site. That choice is asked for through the
 * transport only once another wallet shows up. The router also reports
 * the other wallet through the transport, so Gleam's popup can offer to
 * take over. Extension content scripts run in no guaranteed order. The
 * router captures a wallet that got there first, one that assigns the
 * slot later, and one that redefines it and announces
 * `arweaveWalletLoaded`. PermawebOS skips installing when the slot is
 * taken, so it ends up behind `window.permawebConnect` instead, and
 * Gleam announces it. Since another wallet may still be on its way, a
 * call made before `OTHER_WALLET_SETTLE_MS` past DOMContentLoaded waits,
 * and so does Gleam's own `arweaveWalletLoaded`.
 *
 * `window.gleam` never forwards. A dApp can offer its own "Connect with
 * Gleam" button (README.md § For dApp developers), announced at once
 * with `gleamWalletLoaded`. `window.permawebConnect` works the same way
 * as the router (`installPermawebSlot`).
 *
 * Returns a teardown that stops listening and reclaiming the slot, for
 * tests.
 */
export function installProvider({ transport, walletVersion, arweaveWalletName }: InstallProviderOptions): () => void {
  const providerListener = new AbortController();
  const gleamProvider = new GleamProvider(transport, walletVersion, providerListener.signal);
  const gleam = gleamProvider as unknown as WalletLike;
  const walletWindow = window as unknown as WalletWindow;
  try {
    // Read-only. A page script or another wallet can't swap it out by assignment.
    Object.defineProperty(window, "gleam", { value: gleamProvider, configurable: true, enumerable: true, writable: false });
  } catch {
    // Something made `window.gleam` non-configurable first; leave it alone.
  }
  const permaweb = installPermawebSlot({
    gleam: gleamProvider,
    walletVersion,
    target: async () => {
      if (!decided()) await whenDecided();
      return permawebTarget();
    },
    likelyTarget: () => (decided() ? permawebTarget() : (permaweb?.permawebOS() ?? gleam)),
  });
  let captured: WalletLike | null = null;
  /** Null until the content script says whether this site has a grant. */
  let useGleam: boolean | null = null;
  /** False until every wallet extension's injected script has had the chance to run. */
  let settled = false;
  let waiters: Array<() => void> = [];
  /** The wallet the last `arweaveWalletLoaded` was for. Each wallet that ends up behind the slot is announced once. Undefined until the first. */
  let announced: WalletLike | null | undefined;
  let dispatching = false;
  const reported = createOtherWalletDedup();
  let modeTimeout: ReturnType<typeof setTimeout> | undefined;
  let settleTimeout: ReturnType<typeof setTimeout> | undefined;

  const isSurfaceMethod = (prop: PropertyKey): boolean =>
    typeof prop === "string" && (PROVIDER_SURFACE_METHODS as readonly string[]).includes(prop);

  const other = (): WalletLike | null => {
    return captured ?? permaweb?.permawebOS() ?? null;
  };

  /** Whether a call made now reaches the wallet the site will keep using. */
  const decided = (): boolean => useGleam === true || (other() ? useGleam !== null : settled);

  const wake = (): void => {
    if (!decided()) return;
    const ready = waiters;
    waiters = [];
    for (const resolve of ready) resolve();
  };

  const nameOf = (wallet: WalletLike): string =>
    wallet === permaweb?.permawebOS() ? "PermawebOS" : typeof wallet.walletName === "string" ? wallet.walletName : "";

  const report = (used: boolean): void => {
    const wallet = other();
    if (!wallet || !reported.firstReport(used)) return;
    transport.reportOtherWallet({ walletName: nameOf(wallet), used });
  };

  const reportPermissions = (value: unknown): void => {
    const wallet = other();
    if (!wallet || !Array.isArray(value)) return;
    const permissions = value.filter((permission): permission is string => typeof permission === "string");
    if (permissions.length === 0 || !reported.newPermissions(permissions)) return;
    transport.reportOtherWallet({ walletName: nameOf(wallet), used: true, permissions });
  };

  const setMode = (value: boolean): void => {
    useGleam = value;
    clearTimeout(modeTimeout);
    wake();
  };

  const requestMode = (): void => {
    if (modeTimeout !== undefined || useGleam !== null) return;
    modeTimeout = setTimeout(() => {
      if (useGleam === null) setMode(false);
    }, SITE_MODE_WAIT_MS);
    transport.requestSiteMode();
  };

  const noteOther = (): void => {
    if (!other()) return;
    report(false);
    requestMode();
  };

  const whenDecided = (): Promise<void> => {
    noteOther();
    return new Promise((resolve) => {
      waiters.push(resolve);
      wake();
    });
  };

  const target = (): WalletLike => (useGleam === true ? gleam : (other() ?? gleam));

  /** A site left on Wander gets no Gleam prompt from its PermawebOS button if PermawebOS is missing. */
  const permawebTarget = (): WalletLike | null => {
    if (useGleam === true) return gleam;
    return permaweb?.permawebOS() ?? (other() ? null : gleam);
  };

  const invoke = (prop: PropertyKey, args: unknown[]): unknown => {
    const wallet = target();
    const method = wallet[prop];
    if (typeof method !== "function") {
      throw new TypeError(`window.arweaveWallet.${String(prop)} is not a function.`);
    }
    // Only a wallet API call counts as the site using the wallet. Any script can call `toString` or poke the other wallet's own helpers.
    const forwarded = wallet !== gleam && isSurfaceMethod(prop);
    if (forwarded) report(true);
    if (forwarded && prop === "connect") reportPermissions(args[0]);
    const result = (method as (...rest: unknown[]) => unknown).apply(wallet, args);
    if (forwarded && prop === "getPermissions") {
      Promise.resolve(result).then(reportPermissions, () => undefined);
    }
    return result;
  };

  /** One function per name. A dApp that cached `arweaveWallet.connect` still reaches whichever wallet the site uses at call time. */
  const methods = new Map<PropertyKey, (...args: unknown[]) => unknown>();
  const methodFor = (prop: PropertyKey) => {
    let method = methods.get(prop);
    if (!method) {
      method = (...args: unknown[]) => {
        if (decided()) return invoke(prop, args);
        return whenDecided().then(() => invoke(prop, args));
      };
      methods.set(prop, method);
    }
    return method;
  };

  /**
   * Until the site's wallet is known, a feature check such as
   * `"signMessage" in arweaveWallet` sees every method either wallet has.
   * A sync value such as `walletName` can't wait for that. It comes from
   * the likelier wallet instead.
   */
  const eitherHasMethod = (prop: PropertyKey): boolean => isSurfaceMethod(prop) || typeof other()?.[prop] === "function";

  /**
   * While Gleam answers in another wallet's slot, the slot keeps that
   * wallet's name. A site that saved "Wander" as its choice looks for
   * Wander's name. Without this it would find no wallet to sign with.
   * `window.gleam` still says "Gleam".
   */
  const slotName = (): string | undefined => {
    if (target() !== gleam) return undefined;
    if (arweaveWalletName !== undefined) return arweaveWalletName;
    const name = other()?.walletName;
    return typeof name === "string" ? name : undefined;
  };

  const router = new Proxy(Object.create(null) as WalletLike, {
    get(_shell, prop) {
      if (prop === ROUTER_MARK) return true;
      if (prop === "walletName") {
        const name = slotName();
        if (name !== undefined) return name;
      }
      const value = Reflect.get(target(), prop);
      if (typeof value === "function" || (value === undefined && !decided() && eitherHasMethod(prop))) {
        return methodFor(prop);
      }
      return value;
    },
    has(_shell, prop) {
      return prop in target() || (!decided() && eitherHasMethod(prop));
    },
    set(_shell, prop, value) {
      return Reflect.set(target(), prop, value);
    },
    ownKeys() {
      return Reflect.ownKeys(target());
    },
    /** The shell has no own properties. A Proxy may report any property its target lacks as configurable, so each one is. */
    getOwnPropertyDescriptor(_shell, prop) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target(), prop);
      if (!descriptor) return undefined;
      const value =
        typeof descriptor.value === "function"
          ? methodFor(prop)
          : prop === "walletName"
            ? (slotName() ?? descriptor.value)
            : descriptor.value;
      return "value" in descriptor ? { ...descriptor, value, configurable: true } : { ...descriptor, configurable: true };
    },
  });

  const announce = (): void => {
    const wallet = other();
    if (announced !== undefined && announced === wallet) return;
    announced = wallet;
    dispatching = true;
    try {
      window.dispatchEvent(new CustomEvent("arweaveWalletLoaded"));
    } finally {
      dispatching = false;
    }
  };

  const capture = (value: unknown): void => {
    if (!isWalletLike(value) || isRouter(value) || value === gleam) return;
    captured = value;
    noteOther();
    wake();
  };

  capture(walletWindow.arweaveWallet);
  if (!claimSlot(router, capture)) return () => undefined;

  const reclaim = (): void => {
    if (dispatching) return;
    const current = walletWindow.arweaveWallet;
    if (current !== router) {
      capture(current);
      claimSlot(router, capture);
    }
    // This listener was added before any page script's. They already read the router.
    if (other()) announced = other();
  };
  /**
   * PermawebOS skips a taken slot. It announces `arweaveWalletLoaded`
   * only while it holds the slot itself, so Gleam announces it instead.
   * This listener was added before any page script's, so they read
   * Gleam's slot.
   */
  const onPermawebLoaded = (): void => {
    if (!permaweb?.reclaim()) return;
    noteOther();
    if (settled) announce();
  };
  const settle = (): void => {
    settled = true;
    // PermawebOS announces itself only once its first read returns. A
    // slot it defined is taken back here too, before the site's wallet code runs.
    permaweb?.reclaim();
    noteOther();
    wake();
    announce();
    // Held until PermawebOS has had its chance to take the slot. A dApp hears about the shim only in its absence.
    if (permaweb?.gleamOnly()) window.dispatchEvent(new CustomEvent("permawebConnectLoaded"));
  };
  const scheduleSettle = (): void => {
    settleTimeout = setTimeout(settle, OTHER_WALLET_SETTLE_MS);
  };
  const stopSiteMode = transport.onSiteMode(setMode);
  window.addEventListener("arweaveWalletLoaded", reclaim);
  window.addEventListener("permawebConnectLoaded", onPermawebLoaded);
  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", scheduleSettle, { once: true });
  } else {
    scheduleSettle();
  }
  window.dispatchEvent(new CustomEvent("gleamWalletLoaded"));
  // A wallet that installed first is already behind the slot. The page can hear about it now.
  if (other()) announce();
  return () => {
    providerListener.abort();
    clearTimeout(modeTimeout);
    clearTimeout(settleTimeout);
    stopSiteMode();
    window.removeEventListener("arweaveWalletLoaded", reclaim);
    window.removeEventListener("permawebConnectLoaded", onPermawebLoaded);
    window.removeEventListener("DOMContentLoaded", scheduleSettle);
  };
}
