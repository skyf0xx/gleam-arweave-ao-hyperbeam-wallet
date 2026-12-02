import { useEffect, useRef } from "react";
import type { RuntimePort, WalletState } from "@gleam/core";

const LOCK_POLL_MS = 10_000;

/**
 * Calls `onLocked` once the session ends while `watching`. Auto-lock and a
 * lock after a backup pull fire in the background with nothing telling the
 * screen, so it asks. Asking isn't activity, or it would keep the wallet awake.
 */
export function useLockWatch(runtime: RuntimePort, watching: boolean, onLocked: () => void): void {
  const lockedRef = useRef(onLocked);
  useEffect(() => {
    lockedRef.current = onLocked;
  });

  useEffect(() => {
    if (!watching) return;
    const timer = setInterval(() => {
      runtime
        .send<{ recordActivity: boolean }, WalletState>({ type: "getState", payload: { recordActivity: false } })
        .then((state) => {
          if (state.session === null || state.session.unlockedWalletIds.length === 0) lockedRef.current();
        })
        .catch(() => undefined);
    }, LOCK_POLL_MS);
    return () => clearInterval(timer);
  }, [runtime, watching]);
}
