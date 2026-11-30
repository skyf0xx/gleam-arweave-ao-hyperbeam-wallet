import type { WalletSummary } from "@gleam/core";
import { truncateAddress } from "@gleam/ui/src/format/truncate-address.ts";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import type { AirgapSignerPort } from "../../../app-platform/types";
import { useT } from "../../../i18n";

export interface AirgapPairViewProps {
  wallet: WalletSummary;
  signer: AirgapSignerPort;
  onDone: () => void;
}

/** The account's pairing QR, which a browser reads through its paired-signer flow. */
export function AirgapPairView({ wallet, signer, onDone }: AirgapPairViewProps) {
  const t = useT();
  const title = t("airgap.pairTitle", { name: wallet.name });
  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={title} onBack={onDone} />
      <div className="flex flex-1 flex-col gap-5 px-6 pb-6 pt-4 phone:px-5 phone:pb-[calc(1.25rem+var(--safe-bottom,0px))]">
        <signer.PairingQr publicKey={wallet.publicKey} label={title} frameLabel={(frame) => t("airgap.frameOf", frame)} />
        <p className="text-center font-mono text-label text-faint">{truncateAddress(wallet.address, 6)}</p>
        <div className="flex flex-col items-center gap-1 text-center text-body text-foreground">
          <p>{t("airgap.pairIntro")}</p>
          <ol className="flex list-inside list-decimal flex-col gap-1">
            <li>{t("airgap.pairStepOpen")}</li>
            <li>{t("airgap.pairStepChoose")}</li>
            <li>{t("airgap.pairStepScan", { name: wallet.name })}</li>
          </ol>
        </div>
        <p className="text-center text-body text-muted">{t("airgap.pairNeedDevice", { name: wallet.name })}</p>
        <ScreenFooter>
          <Button type="button" onClick={onDone}>
            {t("airgap.done")}
          </Button>
        </ScreenFooter>
      </div>
    </div>
  );
}
