import { useCallback, useEffect, useState } from "react";
import type {
  BackupProvider,
  AutoLockTimeout,
  PasskeyStatus,
  RuntimePort,
} from "@gleam/core";
import { forgetPasskey, passkeysAvailable } from "../../../passkey/webauthn";
import {
  NetworkErrorBanner,
  SkeletonRow,
} from "@gleam/ui/src/components/wallet/index.ts";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { InlineError } from "@gleam/ui/src/primitives/inline-error.tsx";
import { ActionRow, SelectRow, ToggleRow } from "@gleam/ui/src/primitives/setting-rows.tsx";
import { useLockNow, useLockSettings, useSetAutoLockTimeout } from "./useLockSettings";
import { SecurityPhraseSection } from "./SecurityPhraseSection";
import { BiometricSection } from "./BiometricSection";
import { BackupSection } from "./BackupSection";
import { AirgapSection, useAirgapMode } from "../../airgap/index.tsx";
import type { BiometricUnlockPort } from "../../../app-platform/types";
import { useT, type MessageKey } from "../../../i18n";
import { errorText } from "../../../i18n/errors";

const TIMEOUT_OPTIONS = [
  { value: "never", key: "lockSettings.timeoutNever" },
  { value: "immediate", key: "lockSettings.timeoutImmediate" },
  { value: "5min", key: "lockSettings.timeout5min" },
  { value: "1hr", key: "lockSettings.timeout1hr" },
  { value: "4hr", key: "lockSettings.timeout4hr" },
] as const satisfies ReadonlyArray<{ value: AutoLockTimeout; key: MessageKey }>;

export interface LockSettingsViewProps {
  runtime: RuntimePort;
  onBack: () => void;
  onLocked: () => void;
  onSetUpPasskey?: () => Promise<void>;
  passkeysSupported?: boolean;
  biometrics?: BiometricUnlockPort;
  lockOnSystemLock?: boolean;
  backup?: { provider: BackupProvider; open: () => void };
  airgap?: { sheetContainer: HTMLElement | null };
}

export function LockSettingsView({
  runtime,
  onBack,
  onLocked,
  onSetUpPasskey,
  passkeysSupported = passkeysAvailable(),
  biometrics,
  lockOnSystemLock = true,
  backup,
  airgap,
}: LockSettingsViewProps) {
  const t = useT();
  const airgapped = useAirgapMode(runtime, airgap !== undefined) === true;
  const settingsQuery = useLockSettings(runtime);
  const settings = settingsQuery.data ?? null;
  const lockNow = useLockNow(runtime);
  const setTimeoutMutation = useSetAutoLockTimeout(runtime);
  const [actionError, setActionError] = useState<string | null>(null);
  const error = actionError ?? (settingsQuery.isError ? errorText(settingsQuery.error) : null);
  const locking = lockNow.isPending || lockNow.isSuccess;
  const savingTimeout = setTimeoutMutation.isPending ? setTimeoutMutation.variables : null;

  const handleLockNow = () => {
    lockNow.mutate(undefined, {
      onSuccess: onLocked,
      onError: (caught) => setActionError(errorText(caught)),
    });
  };

  const handleSelectTimeout = (autoLockTimeout: AutoLockTimeout) => {
    if (settings?.autoLockTimeout === autoLockTimeout) return;
    setTimeoutMutation.mutate(autoLockTimeout, { onError: (caught) => setActionError(errorText(caught)) });
  };

  const neverText = lockOnSystemLock ? t("lockSettings.neverWithSystemLock") : t("lockSettings.never");
  const afterText = lockOnSystemLock ? t("lockSettings.afterWithSystemLock") : t("lockSettings.after");

  const retry = () => {
    setActionError(null);
    void settingsQuery.refetch();
  };

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("lockSettings.title")} onBack={onBack} />
      {error ? <NetworkErrorBanner onRetry={retry} retrying={settingsQuery.isFetching} /> : null}

      <div className="flex flex-1 flex-col gap-6 px-6 pb-6 pt-4 phone:px-5">
        <div className="flex flex-col">
          <ActionRow
            title={locking ? t("lockSettings.locking") : t("lockSettings.lockNow")}
            description={t("lockSettings.lockNowHint")}
            disabled={locking}
            onClick={() => handleLockNow()}
          />
          {settings === null ? (
            <SkeletonRow />
          ) : (
            <SelectRow<AutoLockTimeout>
              title={t("lockSettings.autoLock")}
              value={settings.autoLockTimeout}
              options={TIMEOUT_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.key),
                description: option.value === "never" ? neverText : afterText,
              }))}
              disabled={savingTimeout !== null}
              onChange={handleSelectTimeout}
            />
          )}
        </div>

        {biometrics || onSetUpPasskey ? (
          <div className="flex flex-col">
            {biometrics ? <BiometricSection runtime={runtime} biometrics={biometrics} /> : null}
            {onSetUpPasskey ? (
              <PasskeySection runtime={runtime} supported={passkeysSupported} onSetUp={onSetUpPasskey} />
            ) : null}
          </div>
        ) : null}

        {backup ? <BackupSection runtime={runtime} provider={backup.provider} onOpen={backup.open} disabled={airgapped} /> : null}

        <div className="flex flex-col gap-4">
          <SecurityPhraseSection runtime={runtime} />
          {airgap ? (
            <AirgapSection runtime={runtime} sheetContainer={airgap.sheetContainer} biometrics={biometrics} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

type PasskeyState =
  | { kind: "loading" }
  | { kind: "ready"; status: PasskeyStatus; busy: boolean; error?: string };

function PasskeySection({
  runtime,
  supported,
  onSetUp,
}: {
  runtime: RuntimePort;
  supported: boolean;
  onSetUp: () => Promise<void>;
}) {
  const t = useT();
  const [passkey, setPasskey] = useState<PasskeyState>({ kind: "loading" });

  const loadStatus = useCallback(async () => {
    try {
      const status = await runtime.send<void, PasskeyStatus>({
        type: "getPasskeyStatus",
        payload: undefined,
      });
      setPasskey({
        kind: "ready",
        status: status?.enrolled === true ? status : { enrolled: false },
        busy: false,
      });
    } catch (error) {
      setPasskey({
        kind: "ready",
        status: { enrolled: false },
        busy: false,
        error: errorText(error),
      });
    }
  }, [runtime]);

  useEffect(() => {
    void loadStatus();
    const onFocus = () => void loadStatus();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadStatus]);

  const handleSetUp = async () => {
    if (passkey.kind !== "ready") return;
    setPasskey({ ...passkey, busy: true, error: undefined });
    try {
      await onSetUp();
    } catch (error) {
      setPasskey({
        ...passkey,
        busy: false,
        error: errorText(error),
      });
      return;
    }
    setPasskey({ ...passkey, busy: false });
  };

  const handleRemove = async () => {
    if (passkey.kind !== "ready" || !passkey.status.enrolled) return;
    const { credentialId } = passkey.status;
    setPasskey({ ...passkey, busy: true, error: undefined });
    try {
      await runtime.send<void, void>({
        type: "removePasskey",
        payload: undefined,
      });
      forgetPasskey(credentialId);
      setPasskey({ kind: "ready", status: { enrolled: false }, busy: false });
    } catch (error) {
      setPasskey({
        ...passkey,
        busy: false,
        error: errorText(error),
      });
    }
  };

  return (
    <div>
      {passkey.kind === "loading" ? (
        <SkeletonRow />
      ) : (
        <ToggleRow
          title={t("lockSettings.passkey")}
          description={
            passkey.status.enrolled || supported ? t("lockSettings.passkeySetUpHint") : t("lockSettings.passkeyUnavailable")
          }
          checked={passkey.status.enrolled}
          disabled={passkey.busy || (!passkey.status.enrolled && !supported)}
          onToggle={() => void (passkey.status.enrolled ? handleRemove() : handleSetUp())}
        />
      )}
      {passkey.kind === "ready" && passkey.error ? <InlineError className="pt-1">{passkey.error}</InlineError> : null}
    </div>
  );
}
