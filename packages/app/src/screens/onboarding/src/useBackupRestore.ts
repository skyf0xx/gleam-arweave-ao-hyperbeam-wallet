import { useEffect, useState } from "react";
import type { RuntimePort } from "@gleam/core";
import { usePlatform } from "../../../app-platform/context";
import { t } from "../../../i18n";
import { errorText } from "../../../i18n/errors";
import { PasskeyError, passkeysAvailable, readAnyPasskeyPrf } from "../../../passkey/webauthn";

const RESTORE_PENDING_KEY = "session:onboardingRestorePending";

export type RestorePasskey = { credentialId: string; prfSalt: string };

export interface BackupRestoreOptions {
  runtime: RuntimePort;
  account: string | null;
  onFound: (passkeys: RestorePasskey[]) => void;
  onResume: () => void;
  onComplete: () => void;
}

/**
 * The Google sign-in window closes the action popup, but the background
 * carries on, so a popup reopened mid-restore picks it up where it was.
 */
export function useBackupRestore({ runtime, account, onFound, onResume, onComplete }: BackupRestoreOptions) {
  const { ephemeralState, capabilities } = usePlatform();
  const [busy, setBusy] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [resuming, setResuming] = useState(account !== null);

  const find = async () => {
    setBusy(true);
    setError(undefined);
    await ephemeralState.set(RESTORE_PENDING_KEY, true).catch(() => {});
    try {
      const { found, passkeys } = await runtime.send<void, { found: boolean; passkeys?: RestorePasskey[] }>({
        type: "findBackup",
        payload: undefined,
      });
      if (found) {
        onFound(capabilities.passkey && passkeysAvailable() ? (passkeys ?? []) : []);
        return;
      }
      setError(t("errors.backupFileMissing"));
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
    await ephemeralState.remove(RESTORE_PENDING_KEY).catch(() => {});
  };

  useEffect(() => {
    if (account === null) return;
    let cancelled = false;
    void ephemeralState
      .get(RESTORE_PENDING_KEY)
      .catch(() => undefined)
      .then((pending) => {
        if (cancelled) return;
        setResuming(false);
        if (pending !== true) return;
        onResume();
        void find();
      });
    return () => {
      cancelled = true;
    };
    // Once, on mount: a later render must not restart a restore the user backed out of.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const leave = () => {
    void ephemeralState.remove(RESTORE_PENDING_KEY).catch(() => {});
    setError(undefined);
  };

  const restoreWith = async (open: () => Promise<{ password: string } | { credentialId: string; prfOutput: string }>) => {
    setBusy(true);
    setError(undefined);
    try {
      const payload = await open();
      setPasskeyBusy(false);
      await runtime.send<typeof payload, { unlockedWalletIds: string[] }>({ type: "restoreBackup", payload });
      await ephemeralState.remove(RESTORE_PENDING_KEY).catch(() => {});
      onComplete();
    } catch (caught) {
      setError(caught instanceof PasskeyError ? caught.message : errorText(caught));
    } finally {
      setPasskeyBusy(false);
      setBusy(false);
    }
  };

  return {
    resuming,
    busy,
    passkeyBusy,
    error,
    find: () => void find(),
    leave,
    withPassword: (password: string) => void restoreWith(async () => ({ password })),
    withPasskey: (passkeys: RestorePasskey[]) =>
      void restoreWith(() => {
        setPasskeyBusy(true);
        return readAnyPasskeyPrf(passkeys);
      }),
  };
}
