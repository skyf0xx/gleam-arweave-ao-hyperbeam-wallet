import { Beam } from "@gleam/ui/src/primitives/beam.tsx";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { Sheet } from "@gleam/ui/src/primitives/sheet.tsx";
import { useT } from "../../../i18n";

export interface RemoveAirgapSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  container: HTMLElement | null;
  walletName: string;
  removing: boolean;
  error?: string;
  onConfirm: () => void;
}

/**
 * Removing an air-gapped wallet loses nothing: the key is on the phone and
 * its pairing code adds it back. So it asks in a sheet, without the
 * keyfile warnings of the remove step.
 */
export function RemoveAirgapSheet({ open, onOpenChange, container, walletName, removing, error, onConfirm }: RemoveAirgapSheetProps) {
  const t = useT();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} label={t("walletDetail.removeAirgap")} container={container}>
      <div className="flex flex-col gap-4 px-6 pb-6 pt-4 phone:px-5">
        <Beam className="w-20" />
        <h2 className="text-h2 font-semibold text-foreground">{t("walletDetail.removeAirgap")}</h2>
        <p className="text-body text-muted">{t("walletDetail.removeAirgapBody", { name: walletName })}</p>
        <p className="text-body text-muted">{t("walletDetail.removeAirgapPairAgain")}</p>
        {error ? (
          <p role="alert" className="text-caption leading-relaxed text-warning">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col gap-3 pt-2">
          <Button type="button" variant="destructive" disabled={removing} aria-busy={removing} onClick={onConfirm}>
            {t("walletDetail.removeAirgapConfirm")}
          </Button>
          <Button type="button" variant="secondary" disabled={removing} onClick={() => onOpenChange(false)}>
            {t("airgap.cancel")}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
