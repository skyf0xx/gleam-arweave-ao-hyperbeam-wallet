import { useState } from "react";
import { PasswordField } from "@gleam/ui/src/components/onboarding/index.ts";
import { Beam } from "@gleam/ui/src/primitives/beam.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { Sheet } from "@gleam/ui/src/primitives/sheet.tsx";
import type { BiometricUnlockPort } from "../../../app-platform/types";
import { useT } from "../../../i18n";
import { errorText } from "../../../i18n/errors";

export interface DisableAirgapSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  container: HTMLElement | null;
  /** Offered before the password when a biometric unlock is set up. */
  biometrics?: BiometricUnlockPort;
  /** Rejects when `password` doesn't open the vault. */
  onTurnOff: (password: string) => Promise<void>;
}

/**
 * Turning the mode off takes the same password or biometric check as an
 * unlock, so someone holding the unlocked phone can't take it back online.
 */
export function DisableAirgapSheet({ open, onOpenChange, container, biometrics, onTurnOff }: DisableAirgapSheetProps) {
  const t = useT();
  const [askPassword, setAskPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const close = (next: boolean) => {
    if (!next) {
      setAskPassword(false);
      setPassword("");
      setError(undefined);
    }
    onOpenChange(next);
  };

  const turnOff = async (candidate: string) => {
    await onTurnOff(candidate);
    close(false);
  };

  const confirm = async () => {
    setBusy(true);
    setError(undefined);
    try {
      if (askPassword) {
        await turnOff(password);
        return;
      }
      const stored = await biometricPassword(biometrics);
      if (stored !== null) {
        try {
          await turnOff(stored);
          return;
        } catch {
          // The stored password no longer opens the vault; the typed one decides.
        }
      }
      setAskPassword(true);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={close} label={t("airgap.turnOff")} container={container}>
      <form
        className="flex flex-col gap-4 px-6 pb-6 pt-4 phone:px-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && (!askPassword || password.length > 0)) void confirm();
        }}
      >
        <Beam className="w-20" />
        <h2 className="text-h2 font-semibold text-foreground">{t("airgap.turnOff")}</h2>
        <p className="text-body text-muted">{t("airgap.turnOffBody")}</p>
        {askPassword ? (
          <PasswordField
            label={t("lockSettings.password")}
            placeholder={t("lockSettings.passwordPlaceholder")}
            autoFocus
            autoComplete="current-password"
            value={password}
            disabled={busy}
            onChange={(event) => {
              setPassword(event.target.value);
              setError(undefined);
            }}
            errorMessage={error}
          />
        ) : null}
        <div className="flex flex-col gap-3 pt-2">
          <Button type="submit" disabled={busy || (askPassword && password.length === 0)} aria-busy={busy}>
            {t("airgap.turnOff")}
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => close(false)}>
            {t("airgap.stay")}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

/** The password behind a biometric check, or `null` when none is set up or the check didn't pass. */
async function biometricPassword(biometrics: BiometricUnlockPort | undefined): Promise<string | null> {
  if (!biometrics || !(await biometrics.isEnrolled().catch(() => false))) return null;
  return biometrics.readPassword().catch(() => null);
}
