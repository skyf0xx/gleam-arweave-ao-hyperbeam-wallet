import { useId, useState } from "react";
import type { WalletSummary } from "@gleam/core";
import { truncateAddress } from "@gleam/ui/src/format/truncate-address.ts";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { ChevronIcon } from "@gleam/ui/src/primitives/chevron-icon.tsx";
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
      <div className="flex flex-1 flex-col px-6 pb-6 pt-4 phone:px-5 phone:pb-[calc(1.25rem+var(--safe-bottom,0px))]">
        <div className="flex flex-col gap-3">
          <signer.PairingQr publicKey={wallet.publicKey} label={title} frameLabel={(frame) => t("airgap.frameOf", frame)} />
          {/* Name beside address, so the other device can be checked against the wallet it paired. */}
          <p className="text-center text-label">
            <span className="font-semibold text-foreground">{wallet.name}</span>
            <span className="text-faint"> · </span>
            <span className="font-mono text-muted">{truncateAddress(wallet.address, 6)}</span>
          </p>
        </div>
        {/* Centred as a block, left-aligned inside, so the numbers line up. */}
        <div className="mt-8 flex justify-center">
          <div className="text-body text-foreground">
            <p>{t("airgap.pairIntro")}</p>
            <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 marker:text-muted">
              <li>{t("airgap.pairStepOpen")}</li>
              <li>{t("airgap.pairStepChoose")}</li>
              <li>{t("airgap.pairStepScan", { name: wallet.name })}</li>
            </ol>
          </div>
        </div>
        <HowPairingWorks />
        <ScreenFooter className="mt-4">
          <Button type="button" onClick={onDone}>
            {t("airgap.done")}
          </Button>
        </ScreenFooter>
      </div>
    </div>
  );
}

/**
 * Folded, so the steps stay the screen's one instruction. In the page rather
 * than the footer: the phone pins the footer, and an open list there would
 * cover the steps on a short screen.
 */
function HowPairingWorks() {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-auto flex flex-col items-center gap-3 pt-10">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-1 text-label text-muted hover:text-foreground phone:min-h-11"
      >
        {t("airgap.pairHowTitle")}
        <ChevronIcon open={open} />
      </button>
      {open ? (
        <ol id={id} className="flex list-decimal flex-col gap-1.5 pl-5 text-label text-muted marker:text-faint">
          <li>{t("airgap.pairHowRequests")}</li>
          <li>{t("airgap.pairHowSign")}</li>
          <li>{t("airgap.pairHowKeys")}</li>
        </ol>
      ) : null}
    </div>
  );
}
