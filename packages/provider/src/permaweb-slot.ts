import { PROVIDER_EVENT, type ProviderSurfaceMethod } from "@gleam/messaging/src/page-protocol.ts";
import { WALLET_NAME, type GleamProvider } from "./provider";

export type WalletLike = Record<PropertyKey, unknown>;
type PermawebWindow = { permawebConnect?: unknown };

export function isWalletLike(value: unknown): value is WalletLike {
  return value !== null && (typeof value === "object" || typeof value === "function");
}

/**
 * What PermawebOS's dApp SDK checks before it treats `window.permawebConnect`
 * as a wallet (`walletVersion`, `events.on`/`off` and every one of these
 * as a function). Its connect button then calls only `connect`,
 * `disconnect` and the reads behind `getSnapshot`.
 */
const PERMAWEB_CONNECT_METHODS = [
  "connect",
  "disconnect",
  "getPermissions",
  "getActiveAddress",
  "getActivePublicKey",
  "getAllAddresses",
  "getWalletNames",
  "getArweaveConfig",
  "signMessage",
  "verifyMessage",
  "signature",
  "privateHash",
  "encrypt",
  "decrypt",
  "signDataItem",
  "batchSignDataItem",
  "sign",
  "dispatch",
] as const satisfies readonly (ProviderSurfaceMethod & keyof GleamProvider)[];

type PermawebListener = (payload: unknown) => void;
type Events = { on?: unknown; off?: unknown };

/**
 * The events the SDK's `subscribe` listens for on `permawebConnect.events`,
 * each fed from the window event Gleam already posts. Gleam has no
 * permissions-change event, so `permissions` never fires; the SDK reads
 * permissions again through `getPermissions`.
 */
const GLEAM_EVENT_SOURCES: Record<string, ReadonlyArray<[string, (detail: unknown) => unknown]>> = {
  connect: [[PROVIDER_EVENT.CONNECT, () => null]],
  disconnect: [[PROVIDER_EVENT.DISCONNECT, () => null]],
  activeAddress: [
    [PROVIDER_EVENT.CONNECT, (detail) => (detail as { activeAddress?: unknown } | null)?.activeAddress],
    [PROVIDER_EVENT.WALLET_SWITCH, (detail) => (detail as { address?: unknown } | null)?.address],
  ],
};

export interface PermawebSlotOptions {
  gleam: GleamProvider;
  walletVersion: string;
  /**
   * The wallet the site's PermawebOS button reaches, once the site's wallet
   * is known: Gleam, PermawebOS, or null when the site uses another wallet
   * and PermawebOS isn't here to answer.
   */
  target: () => Promise<WalletLike | null>;
  /** The same choice without waiting, for events and plain properties. */
  likelyTarget: () => WalletLike | null;
}

export interface PermawebSlot {
  /** PermawebOS, once it has defined `window.permawebConnect`. */
  permawebOS: () => WalletLike | null;
  /**
   * Takes `window.permawebConnect` back after PermawebOS defined it, keeping
   * PermawebOS to forward to. True when PermawebOS was behind the slot.
   */
  reclaim: () => boolean;
  /** Whether the slot holds Gleam's object and no PermawebOS is behind it. */
  gleamOnly: () => boolean;
  /** Whether `value` is the object Gleam keeps in the slot. */
  isShim: (value: unknown) => boolean;
}

/**
 * Holds `window.permawebConnect` in PermawebOS's shape, the way the router
 * holds `window.arweaveWallet`: each call reaches Gleam on a site the user
 * picked Gleam for, and PermawebOS everywhere else. Without that, a site's
 * PermawebOS button keeps reaching PermawebOS after "Use Gleam here".
 *
 * PermawebOS's injected script defines the slot unconditionally, configurable
 * and read-only, then announces `permawebConnectLoaded`, so `reclaim` runs on
 * that event and keeps what PermawebOS defined. Returns null when the slot
 * can't be held.
 */
export function installPermawebSlot({ gleam, walletVersion, target, likelyTarget }: PermawebSlotOptions): PermawebSlot | null {
  const slotWindow = window as unknown as PermawebWindow;
  let permawebOS: WalletLike | null = null;

  const call = async (method: PropertyKey, args: unknown[]): Promise<unknown> => {
    const wallet = await target();
    if (!wallet) {
      throw new Error("This site uses another wallet. Choose Gleam for it in the Gleam popup to connect with Gleam.");
    }
    const fn = wallet[method];
    if (typeof fn !== "function") throw new TypeError(`window.permawebConnect.${String(method)} is not a function.`);
    return (fn as (...rest: unknown[]) => unknown).apply(wallet, args);
  };

  // A listener added before the site's wallet is known hears whichever
  // wallet the site turns out to use, so it is attached to both and each
  // copy passes events on only while its wallet is the site's.
  const bridges = new Map<PermawebListener, Array<() => void>>();
  const events = {
    on(name: unknown, listener: unknown): void {
      if (typeof name !== "string" || typeof listener !== "function") return;
      const notify = listener as PermawebListener;
      const removers = (GLEAM_EVENT_SOURCES[name] ?? []).map(([windowEvent, read]) => {
        const bridge: EventListener = (event) => {
          if (likelyTarget() !== (gleam as unknown as WalletLike)) return;
          const payload = read((event as CustomEvent).detail);
          if (name !== "activeAddress" || typeof payload === "string") notify(payload);
        };
        window.addEventListener(windowEvent, bridge);
        return () => window.removeEventListener(windowEvent, bridge);
      });
      const theirs = permawebOS?.events as Events | undefined;
      if (typeof theirs?.on === "function" && typeof theirs.off === "function") {
        const wallet = permawebOS;
        const relay: PermawebListener = (payload) => {
          if (likelyTarget() === wallet) notify(payload);
        };
        theirs.on.call(theirs, name, relay);
        removers.push(() => (theirs.off as (...rest: unknown[]) => unknown).call(theirs, name, relay));
      }
      bridges.set(notify, [...(bridges.get(notify) ?? []), ...removers]);
    },
    off(name: unknown, listener: unknown): void {
      if (typeof name !== "string" || typeof listener !== "function") return;
      for (const remove of bridges.get(listener as PermawebListener) ?? []) remove();
      bridges.delete(listener as PermawebListener);
    },
  };

  const own: WalletLike = { walletVersion, events };
  for (const method of PERMAWEB_CONNECT_METHODS) own[method] = (...args: unknown[]) => call(method, args);

  // A Proxy so the site still reaches what PermawebOS offers beyond the
  // methods above while it uses PermawebOS. Writes are refused, so a page
  // script can't swap a method out.
  const shim = new Proxy(own, {
    get(shell, prop) {
      const current = likelyTarget();
      const forwardsToPermaweb = permawebOS !== null && current === permawebOS;
      if (prop === "walletName" && !forwardsToPermaweb) return WALLET_NAME;
      // Gleam's methods and events wrap PermawebOS's; plain values are its own.
      const wrapped = prop in shell && prop !== "walletVersion";
      if (wrapped || !forwardsToPermaweb) return Reflect.get(shell, prop);
      const value = permawebOS![prop];
      return typeof value === "function" ? (...args: unknown[]) => call(prop, args) : value;
    },
    has(shell, prop) {
      return prop === "walletName" || prop in shell || (permawebOS !== null && prop in permawebOS);
    },
    set: () => false,
    defineProperty: () => false,
    deleteProperty: () => false,
  });

  const define = (): boolean => {
    try {
      // Configurable, so PermawebOS's own `defineProperty` doesn't throw in
      // its script; `reclaim` takes the slot back after it.
      Object.defineProperty(window, "permawebConnect", { value: shim, configurable: true, enumerable: true, writable: false });
      return true;
    } catch {
      return false;
    }
  };

  const reclaim = (): boolean => {
    const current = slotWindow.permawebConnect;
    if (current !== shim && isWalletLike(current)) {
      permawebOS = current;
      define();
    }
    return permawebOS !== null;
  };

  reclaim();
  if (slotWindow.permawebConnect !== shim && !define()) return null;
  return {
    permawebOS: () => permawebOS,
    reclaim,
    gleamOnly: () => permawebOS === null && slotWindow.permawebConnect === shim,
    isShim: (value) => value === shim,
  };
}
