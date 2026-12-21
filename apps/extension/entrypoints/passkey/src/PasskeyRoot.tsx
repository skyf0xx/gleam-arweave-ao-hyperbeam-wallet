import { useEffect, useState } from "react";
import { isThemeSettings, type RuntimePort, type ThemeSettings } from "@gleam/core";
import { UnlockView } from "@gleam/app/src/screens/unlock/index.tsx";
import { PasskeySetup, type PasskeySetupProps } from "./PasskeySetup";
import { useT } from "@gleam/app/src/i18n/index.tsx";
import { LocalizedRoot } from "@gleam/app/src/i18n/LocalizedRoot.tsx";
import { applyDocumentTheme } from "@gleam/app/src/theme.tsx";

export interface PasskeyRootProps {
  mode: "setup" | "unlock";
  runtime: RuntimePort;
  onFinish: (reopenPopup: boolean) => void;
  createPasskey?: PasskeySetupProps["createPasskey"];
}

// Unlock reuses the popup's unlock screen, with the passkey prompt already started. The password stays available if the passkey is not at hand.
export function PasskeyRoot(props: PasskeyRootProps) {
  return (
    <LocalizedRoot>
      <PasskeyContent {...props} />
    </LocalizedRoot>
  );
}

function PasskeyContent({ mode, runtime, onFinish, createPasskey }: PasskeyRootProps) {
  const t = useT();
  const [theme, setTheme] = useState<ThemeSettings["theme"]>("light");

  useEffect(() => {
    void (async () => {
      try {
        const settings = await runtime.send<void, ThemeSettings>({ type: "getThemePreference", payload: undefined });
        setTheme(isThemeSettings(settings) ? settings.theme : "light");
      } catch {
        setTheme("light");
      }
    })();
  }, [runtime]);

  useEffect(() => {
    applyDocumentTheme(theme);
  }, [theme]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {mode === "setup" ? (
        <PasskeySetup runtime={runtime} onDone={() => onFinish(false)} createPasskey={createPasskey} />
      ) : (
        <UnlockView
          runtime={runtime}
          tagline={t("extension.passkeyTagline")}
          autoStartPasskey
          onUnlocked={() => onFinish(true)}
          onResetComplete={() => onFinish(true)}
        />
      )}
    </div>
  );
}
