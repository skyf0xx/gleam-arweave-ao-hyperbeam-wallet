import { Beam } from "@gleam/ui/src/primitives/beam.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { InlineError } from "@gleam/ui/src/primitives/inline-error.tsx";
import { Sheet } from "@gleam/ui/src/primitives/sheet.tsx";
import { useT } from "../../../i18n";

export interface EnableAirgapSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  container: HTMLElement | null;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onLearnMore: () => void;
}

export function EnableAirgapSheet({ open, onOpenChange, container, busy, error, onConfirm, onLearnMore }: EnableAirgapSheetProps) {
  const t = useT();
  // The bold half of the sentence is its own message, so each language can place it.
  const [before, after = ""] = t("airgap.usedOnline").split("{safer}");
  return (
    <Sheet open={open} onOpenChange={onOpenChange} label={t("airgap.turnOn")} container={container}>
      <div className="flex flex-col gap-4 px-6 pb-6 pt-4 phone:px-5">
        <Beam className="w-20" />
        <h2 className="text-h2 font-semibold text-foreground">{t("airgap.turnOn")}</h2>
        <p className="text-body text-muted">{t("airgap.turnOnBody")}</p>
        <p className="text-body font-semibold text-foreground">{t("airgap.responsibility")}</p>
        <p className="text-body text-muted">
          {before}
          <strong className="font-semibold text-foreground">{t("airgap.newWalletSafer")}</strong>
          {after}
        </p>
        <Button variant="link" size="bare" className="self-start" onClick={onLearnMore}>
          {t("airgap.learnMore")}
        </Button>
        {error ? <InlineError>{error}</InlineError> : null}
        <div className="flex flex-col gap-3 pt-2">
          <Button disabled={busy} aria-busy={busy} onClick={onConfirm}>
            {t("airgap.turnOn")}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t("airgap.cancel")}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
