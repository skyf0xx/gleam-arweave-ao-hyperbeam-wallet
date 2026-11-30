import { useEffect, useRef, useState, type ComponentType } from "react";
import type { UREncoder } from "@ngraveio/bc-ur";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { AnimatedQr } from "./AnimatedQr";
import { CameraDeniedNotice, type CameraDeniedHelp } from "./CameraDeniedNotice";
import { QrScanner, type QrScannerProps, type ScannerError } from "./QrScanner";
import { ScanProgress } from "./ScanProgress";
import {
  buildKeystoneSignRequest,
  decodeKeystoneSignature,
  keystoneQrEncoder,
  KEYSTONE_SIGNATURE_UR_TYPE,
  KeystoneSignatureError,
} from "./sign-request";
import type { DeviceSignPanel, DeviceSignPanelProps } from "@gleam/app/src/approval/device-panels.tsx";
import { errorText } from "@gleam/app/src/i18n/errors.ts";
import { t, useT, type MessageKey } from "@gleam/app/src/i18n/index.tsx";
import { useIsAirgapWallet } from "@gleam/app/src/airgap-wallet.ts";

interface PreparedRequest {
  requestId: string;
  encoder: UREncoder;
}

type Prepared = { ok: true; requests: PreparedRequest[] } | { ok: false; message: string };

type ScanFailure = ScannerError | "wrong-request";

type Step =
  | { kind: "show" }
  | { kind: "scan"; attempt: number; percent: number }
  | { kind: "scan-error"; error: ScanFailure };

const SCAN_ERROR: Record<Exclude<ScanFailure, "camera-denied">, MessageKey> = {
  "camera-unavailable": "extension.cameraUnavailable",
  "wrong-type": "extension.scanWrongSignature",
  "wrong-request": "extension.scanWrongRequest",
  invalid: "extension.scanInvalid",
};

/**
 * A phone in Airgap mode signs over the same QR protocol as a Keystone, so
 * the panel is one flow in two sets of words.
 */
const COPY = {
  keystone: {
    show: "extension.scanWithKeystone",
    scanButton: "extension.scanKeystoneSignature",
    scan: "extension.confirmOnKeystone",
    waiting: null,
    back: "extension.showQrAgain",
    request: "extension.signingRequest",
    requestOf: "extension.signingRequestOf",
    errors: SCAN_ERROR,
  },
  airgap: {
    show: null,
    scanButton: "extension.airgapSignedOnPhone",
    // The view's banner says what to do while the camera is open.
    scan: null,
    waiting: "extension.waitingForSignature",
    back: "common.back",
    request: "extension.airgapSigningRequest",
    requestOf: "extension.airgapSigningRequestOf",
    errors: {
      "camera-unavailable": "extension.cameraUnavailable",
      "wrong-type": "extension.airgapScanWrongSignature",
      "wrong-request": "extension.airgapScanWrongRequest",
      invalid: "extension.airgapSignInvalid",
    },
  },
} satisfies Record<string, Record<string, MessageKey | null | typeof SCAN_ERROR>>;

/** Keeps the background's request open while the user works the device without a message per QR frame. */
const ACTIVITY_THROTTLE_MS = 10_000;

/**
 * Builds every request up front, so a batch that can't be shown fails
 * before the user signs any of it.
 */
function prepare({ payloads, wallet }: Pick<DeviceSignPanelProps, "payloads" | "wallet">): Prepared {
  if (wallet.device?.kind !== "keystone") {
    return { ok: false, message: t("extension.keystoneNoFingerprint") };
  }
  const { xfp } = wallet.device;
  try {
    return {
      ok: true,
      requests: payloads.map((payload) => {
        const { requestId, ur } = buildKeystoneSignRequest(payload, xfp);
        return { requestId, encoder: keystoneQrEncoder(ur) };
      }),
    };
  } catch (error) {
    return { ok: false, message: errorText(error) };
  }
}

export interface KeystonePanelOptions {
  /** Where this shell lets the user turn the camera back on. */
  cameraDeniedHelp: CameraDeniedHelp;
  /** Swapped in tests, which have no camera. */
  Scanner?: ComponentType<QrScannerProps>;
}

export function createKeystonePanel({ cameraDeniedHelp, Scanner = QrScanner }: KeystonePanelOptions): DeviceSignPanel {
  return function KeystonePanel({ payloads, wallet, onSignatures, onActivity, onError, onScanning }: DeviceSignPanelProps) {
    const t = useT();
    const [prepared] = useState(() => prepare({ payloads, wallet }));
    const [index, setIndex] = useState(0);
    const [step, setStep] = useState<Step>({ kind: "show" });
    const signatures = useRef<string[]>([]);
    const lastActivity = useRef(0);

    const airgap = useIsAirgapWallet(wallet);
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;

    const failure = prepared.ok ? null : prepared.message;
    useEffect(() => {
      if (failure) onErrorRef.current(failure);
    }, [failure]);

    const onScanningRef = useRef(onScanning);
    onScanningRef.current = onScanning;
    const scanning = step.kind !== "show";
    useEffect(() => {
      onScanningRef.current?.(scanning);
    }, [scanning]);

    // Held back while the air-gapped check runs, so a phone isn't called a Keystone for a frame.
    if (!prepared.ok || airgap === undefined) return <></>;
    const copy = airgap ? COPY.airgap : COPY.keystone;

    const request = prepared.requests[index]!;
    const total = prepared.requests.length;

    const activity = () => {
      const now = Date.now();
      if (now - lastActivity.current < ACTIVITY_THROTTLE_MS) return;
      lastActivity.current = now;
      onActivity();
    };

    const scanAgain = () => setStep({ kind: "scan", attempt: Date.now(), percent: 0 });

    const handleComplete: QrScannerProps["onComplete"] = (ur) => {
      let signature: string;
      try {
        signature = decodeKeystoneSignature(ur, request.requestId);
      } catch (error) {
        const reason = error instanceof KeystoneSignatureError ? error.reason : "invalid";
        setStep({ kind: "scan-error", error: reason });
        return;
      }
      activity();
      signatures.current = [...signatures.current.slice(0, index), signature];
      if (index + 1 < total) {
        setIndex(index + 1);
        setStep({ kind: "show" });
      } else {
        onSignatures(signatures.current);
      }
    };

    return (
      <div className="flex flex-col gap-4">
        {total > 1 ? (
          <p className="text-center text-caption font-semibold text-foreground">
            {t("extension.itemOfTotal", { index: index + 1, total })}
          </p>
        ) : null}

        {step.kind === "show" ? (
          <>
            {copy.show ? <p className="text-center text-label leading-snug text-muted">{t(copy.show)}</p> : null}
            <AnimatedQr
              key={index}
              encoder={request.encoder}
              onFrame={activity}
              label={total > 1 ? t(copy.requestOf, { index: index + 1 }) : t(copy.request)}
            />
            <Button type="button" onClick={scanAgain}>
              {t(copy.scanButton)}
            </Button>
          </>
        ) : null}

        {step.kind === "scan" ? (
          <>
            {copy.scan ? <p className="text-center text-label leading-snug text-muted">{t(copy.scan)}</p> : null}
            <Scanner
              key={step.attempt}
              expectedType={KEYSTONE_SIGNATURE_UR_TYPE}
              onProgress={(percent) => {
                activity();
                setStep((s) => (s.kind === "scan" ? { ...s, percent } : s));
              }}
              onComplete={handleComplete}
              onError={(error) => setStep({ kind: "scan-error", error })}
            />
            <ScanProgress percent={step.percent} />
            {copy.waiting && step.percent === 0 ? <p className="text-center text-caption text-muted">{t(copy.waiting)}</p> : null}
            <Button type="button" variant="secondary" onClick={() => setStep({ kind: "show" })}>
              {t(copy.back)}
            </Button>
          </>
        ) : null}

        {step.kind === "scan-error" ? (
          <>
            {step.error === "camera-denied" ? (
              <CameraDeniedNotice help={cameraDeniedHelp} />
            ) : (
              <p role="alert" className="text-caption leading-snug text-warning">
                {t(copy.errors[step.error])}
              </p>
            )}
            <Button type="button" onClick={scanAgain}>
              {t("extension.scanAgain")}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setStep({ kind: "show" })}>
              {t(copy.back)}
            </Button>
          </>
        ) : null}
      </div>
    );
  };
}
