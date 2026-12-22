import type { RuntimePort, RuntimeMessage, WalletState } from "@gleam/core";

/**
 * The page sits above the wallet view. It and any approval sheet must close
 * before the lock screen shows. A reset also runs `onReset`. That wipes site
 * data. An auto-lock happens unseen in the worker. The lock is detected on the
 * `getState` read that reports the session gone.
 */
export function guardLock<T extends RuntimePort>(runtime: T, onLocked: () => void, onReset: () => void = onLocked): T {
  return {
    ...runtime,
    async send<TPayload, TResponse>(message: RuntimeMessage<TPayload>, target?: string): Promise<TResponse> {
      if (message.type === "lockWallet") onLocked();
      if (message.type === "resetAllWallets") onReset();
      const response = await runtime.send<TPayload, TResponse>(message, target);
      if (message.type === "getState") {
        const state = response as WalletState;
        if (state.session === null || state.session.unlockedWalletIds.length === 0) onLocked();
      }
      return response;
    },
  };
}
