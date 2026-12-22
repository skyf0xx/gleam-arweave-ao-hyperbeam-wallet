import { useEffect, useState } from "react";
import type { AirgapSignRequest, AirgapSignReview, RuntimePort, ScannedAirgapRequest, WalletSummary } from "@gleam/core";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { AlertIcon, CameraIcon } from "@gleam/ui/src/primitives/icons.tsx";
import { ScreenFooter } from "@gleam/ui/src/primitives/screen-footer.tsx";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { InlineError } from "@gleam/ui/src/primitives/inline-error.tsx";
import { usePlatform } from "../../../app-platform/context";
import type { AirgapScanError, AirgapSignerPort } from "../../../app-platform/types";
import { useT, type MessageKey } from "../../../i18n";
import { errorText } from "../../../i18n/errors";
import { AirgapReview } from "./AirgapReview";
import { AirgapStatusScreen } from "./AirgapStatusScreen";
import { useCameraPermission } from "./useCameraPermission";

type Step =
  | { kind: "scan"; attempt: number }
  | { kind: "failed"; reason: Failure }
  | { kind: "review"; review: AirgapSignReview; requestId: string | null }
  | { kind: "signed"; signature: string; requestId: string | null };

type Failure = Exclude<AirgapScanError, "camera-denied">;

const FAILURE_COPY: Record<Failure, { heading: MessageKey; body: MessageKey; retry: MessageKey }> = {
  unreadable: { heading: "airgap.unreadableTitle", body: "airgap.unreadableBody", retry: "airgap.tryAgain" },
  unsupported: { heading: "airgap.unsupportedTitle", body: "airgap.unsupportedBody", retry: "airgap.scanAnother" },
  "camera-unavailable": { heading: "extension.cameraDenied", body: "extension.cameraUnavailable", retry: "airgap.tryAgain" },
};

export interface AirgapSignViewProps {
  runtime: RuntimePort;
  wallet: WalletSummary;
  signer: AirgapSignerPort;
  onDone: () => void;
}

/**
 * Scan a browser's request, review it, sign it, and show the signature
 * for the browser to scan back. The review comes from the runtime, which
 * reads the request's bytes and keeps them for the signature, so what is
 * signed is what was shown.
 */
export function AirgapSignView({ runtime, wallet, signer, onDone }: AirgapSignViewProps) {
  const t = useT();
  const camera = useCameraPermission(usePlatform().cameraPermission);
  const [step, setStep] = useState<Step>({ kind: "scan", attempt: 0 });
  const scanAgain = () => setStep({ kind: "scan", attempt: Date.now() });

  const onRequest = async ({ requestId, ...request }: ScannedAirgapRequest) => {
    try {
      const review = await runtime.send<AirgapSignRequest, AirgapSignReview>({
        type: "prepareAirgapRequest",
        payload: { walletId: wallet.id, ...request },
      });
      setStep({ kind: "review", review, requestId });
    } catch {
      setStep({ kind: "failed", reason: "unsupported" });
    }
  };

  if (step.kind === "review") {
    return (
      <ReviewStep
        runtime={runtime}
        guardTaps={signer.guardTaps}
        review={step.review}
        walletName={wallet.name}
        onSigned={(signature) => setStep({ kind: "signed", signature, requestId: step.requestId })}
        onReject={onDone}
      />
    );
  }

  if (step.kind === "signed") {
    return (
      <div className="flex min-h-full flex-col">
        <ScreenHeader title={t("airgap.signatureTitle")} onBack={onDone} />
        <div className="flex flex-1 flex-col gap-6 px-6 pb-6 pt-4 phone:px-5 phone:pb-[calc(1.25rem+var(--safe-bottom,0px))]">
          <signer.SignatureQr
            signature={step.signature}
            requestId={step.requestId}
            label={t("airgap.signatureTitle")}
            frameLabel={(frame) => t("airgap.frameOf", frame)}
          />
          <p className="text-center text-body text-foreground">{t("airgap.scanSignature")}</p>
          <ScreenFooter>
            <Button type="button" onClick={onDone}>
              {t("airgap.done")}
            </Button>
          </ScreenFooter>
        </div>
      </div>
    );
  }

  if (step.kind === "failed") {
    const copy = FAILURE_COPY[step.reason];
    return (
      <AirgapStatusScreen
        title={t("airgap.scanTitle")}
        icon={step.reason === "camera-unavailable" ? <CameraIcon /> : <AlertIcon />}
        heading={t(copy.heading)}
        body={t(copy.body)}
        primary={{ label: t(copy.retry), onClick: scanAgain }}
        secondary={{ label: t("airgap.cancel"), onClick: onDone }}
        onBack={onDone}
      />
    );
  }

  if (camera.status === undefined) return null;
  if (camera.status !== "granted") {
    const prompt = camera.status === "prompt";
    return (
      <AirgapStatusScreen
        title={t("airgap.cameraTitle")}
        icon={<CameraIcon />}
        heading={prompt ? t("airgap.cameraAllowTitle") : t("airgap.cameraOffTitle")}
        body={prompt ? t("airgap.cameraAllowBody") : t("airgap.cameraOffBody")}
        primary={
          prompt
            ? { label: t("airgap.cameraAllow"), onClick: () => void camera.request() }
            : { label: t("airgap.openSettings"), onClick: () => void camera.openSettings() }
        }
        secondary={{ label: prompt ? t("airgap.notNow") : t("airgap.cancel"), onClick: onDone }}
        onBack={onDone}
      />
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("airgap.scanTitle")} onBack={onDone} />
      <div className="flex flex-1 flex-col gap-4 px-6 pb-6 pt-4 phone:px-5 phone:pb-[calc(1.25rem+var(--safe-bottom,0px))]">
        <signer.RequestScanner
          key={step.attempt}
          progressLabel={(parts) => t("airgap.scanning", parts)}
          onRequest={(request) => void onRequest(request)}
          onError={(error) => (error === "camera-denied" ? camera.denied() : setStep({ kind: "failed", reason: error }))}
        />
        <p className="text-center text-body text-foreground">{t("airgap.holdSteady")}</p>
        <ScreenFooter>
          <Button type="button" variant="secondary" onClick={onDone}>
            {t("airgap.cancel")}
          </Button>
        </ScreenFooter>
      </div>
    </div>
  );
}

function ReviewStep({
  runtime,
  guardTaps,
  review,
  walletName,
  onSigned,
  onReject,
}: {
  runtime: RuntimePort;
  guardTaps: AirgapSignerPort["guardTaps"];
  review: AirgapSignReview;
  walletName: string;
  onSigned: (signature: string) => void;
  onReject: () => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [touchBlocked, setTouchBlocked] = useState(false);

  // Another app's overlay can't pass taps through to Sign.
  useEffect(() => guardTaps?.(() => setTouchBlocked(true)), [guardTaps]);

  const sign = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const { signature } = await runtime.send<{ id: string }, { signature: string }>({ type: "signAirgapRequest", payload: { id: review.id } });
      onSigned(signature);
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  };

  const reject = () => {
    void runtime.send<{ id: string }, void>({ type: "discardAirgapRequest", payload: { id: review.id } }).catch(() => undefined);
    onReject();
  };

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("airgap.reviewTitle")} onBack={reject} busy={busy} />
      <div className="flex flex-1 flex-col gap-4 px-6 pb-6 pt-5 phone:px-5 phone:pb-[calc(1.25rem+var(--safe-bottom,0px))]">
        {touchBlocked ? <InlineError size="label">{t("approval.touchBlocked")}</InlineError> : null}
        <AirgapReview review={review} walletName={walletName} />
        {error ? (
          <p role="alert" className="text-caption leading-snug text-warning">
            {error}
          </p>
        ) : null}
        <ScreenFooter>
          <Button type="button" onClick={() => void sign()} disabled={busy} aria-busy={busy}>
            {t("airgap.sign")}
          </Button>
          <Button type="button" variant="secondary" onClick={reject} disabled={busy}>
            {t("airgap.reject")}
          </Button>
        </ScreenFooter>
      </div>
    </div>
  );
}
