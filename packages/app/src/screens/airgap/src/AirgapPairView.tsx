import { useState, type ReactNode } from "react";
import type { WalletSummary } from "@gleam/core";
import { truncateAddress } from "@gleam/ui/src/format/truncate-address.ts";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { CameraIcon, LockIcon, MonitorIcon } from "@gleam/ui/src/primitives/icons.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { Sheet } from "@gleam/ui/src/primitives/sheet.tsx";
import type { AirgapSignerPort } from "../../../app-platform/types";
import { useT } from "../../../i18n";

export interface AirgapPairViewProps {
  wallet: WalletSummary;
  signer: AirgapSignerPort;
  /** Where "How pairing works" opens its sheet. */
  sheetContainer: HTMLElement | null;
  onDone: () => void;
}

/** The account's pairing QR, which a browser reads through its paired-signer flow. */
export function AirgapPairView({ wallet, signer, sheetContainer, onDone }: AirgapPairViewProps) {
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
        <HowPairingWorks container={sheetContainer} />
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
 * A sheet, not a fold in the page: opened in place it made the page taller
 * than the screen and scrolled the QR out of view.
 */
function HowPairingWorks({ container }: { container: HTMLElement | null }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const title = t("airgap.pairHowTitle");
  return (
    <div className="mt-auto flex justify-center pt-10">
      <button type="button" onClick={() => setOpen(true)} className="text-label text-muted hover:text-foreground phone:min-h-11">
        {title}
      </button>
      <Sheet open={open} onOpenChange={setOpen} label={title} container={container}>
        <div className="flex flex-col gap-5 px-6 pb-6 pt-4 phone:px-5">
          <h2 className="text-h3 font-semibold text-foreground">{title}</h2>
          {/* Facts, not steps: an icon per line rather than numbers, so it doesn't read as more to do. */}
          <ul className="flex flex-col gap-4">
            <Point icon={<MonitorIcon size={20} />}>{t("airgap.pairHowRequests")}</Point>
            <Point icon={<CameraIcon size={20} />}>{t("airgap.pairHowSign")}</Point>
            <Point icon={<LockIcon size={20} />}>{t("airgap.pairHowKeys")}</Point>
          </ul>
          <Button type="button" className="mt-2" onClick={() => setOpen(false)}>
            {t("airgap.done")}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function Point({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 text-body text-foreground">
      <span className="mt-0.5 flex-shrink-0 text-muted">{icon}</span>
      <span>{children}</span>
    </li>
  );
}
