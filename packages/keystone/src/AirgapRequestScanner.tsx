import { useState, type ComponentType } from "react";
import type { AirgapRequestScannerProps, AirgapScanError } from "@gleam/app/src/app-platform/types.ts";
import { AIRGAP_SIGN_REQUEST_UR_TYPE, decodeAirgapSignRequest } from "./airgap-signer";
import { FrameProgress } from "./FrameProgress";
import { QrScanner, type QrScannerProps, type ScannerError } from "./QrScanner";

const SCAN_ERROR: Record<ScannerError, AirgapScanError> = {
  "camera-denied": "camera-denied",
  "camera-unavailable": "camera-unavailable",
  "wrong-type": "unsupported",
  invalid: "unreadable",
};

/** The camera reading a browser's sign request, with its frames counted under it. */
export function createAirgapRequestScanner(Scanner: ComponentType<QrScannerProps> = QrScanner) {
  return function AirgapRequestScanner({ progressLabel, onRequest, onError }: AirgapRequestScannerProps) {
    const [parts, setParts] = useState<{ received: number; total: number } | null>(null);
    return (
      <div className="flex flex-col gap-4">
        <Scanner
          expectedType={AIRGAP_SIGN_REQUEST_UR_TYPE}
          onProgress={(_percent, next) => setParts(next)}
          onComplete={(ur) => {
            try {
              onRequest(decodeAirgapSignRequest(ur));
            } catch {
              onError("unsupported");
            }
          }}
          onError={(error) => onError(SCAN_ERROR[error])}
        />
        {parts ? <FrameProgress done={parts.received} total={parts.total} label={progressLabel(parts)} /> : null}
      </div>
    );
  };
}
