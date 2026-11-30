import { useEffect, useState } from "react";
import type { UREncoder } from "@ngraveio/bc-ur";
import { airgapFingerprint } from "@gleam/core";
import type { AirgapQrProps } from "@gleam/app/src/app-platform/types.ts";
import { AnimatedQr, QR_WIDTH } from "./AnimatedQr";
import { airgapAccountEncoder, airgapSignatureEncoder } from "./airgap-signer";
import { FrameProgress } from "./FrameProgress";

function FramedQr({ encoder, label, frameLabel }: AirgapQrProps & { encoder: UREncoder }) {
  const [frame, setFrame] = useState({ index: 1, total: encoder.fragmentsLength });
  return (
    <div className="flex flex-col gap-4">
      <AnimatedQr encoder={encoder} label={label} onFrame={setFrame} />
      {/* px-4 matches the card's padding (`AnimatedQr`), so the bar spans the code rather than the white around it. */}
      {frame.total > 1 ? (
        <div className={`mx-auto w-full ${QR_WIDTH} px-4`}>
          <FrameProgress done={frame.index} total={frame.total} label={frameLabel(frame)} captioned={false} />
        </div>
      ) : null}
    </div>
  );
}

/** The account's pairing QR. Its fingerprint is derived from the key, so a browser always pairs the same value. */
export function AirgapPairingQr({ publicKey, ...props }: AirgapQrProps & { publicKey: string }) {
  const [encoder, setEncoder] = useState<UREncoder | null>(null);
  useEffect(() => {
    let current = true;
    void airgapFingerprint(publicKey).then((xfp) => {
      if (current) setEncoder(airgapAccountEncoder({ publicKey, xfp }));
    });
    return () => {
      current = false;
    };
  }, [publicKey]);
  return encoder ? <FramedQr key={publicKey} encoder={encoder} {...props} /> : null;
}

export function AirgapSignatureQr({ signature, requestId, ...props }: AirgapQrProps & { signature: string; requestId: string | null }) {
  const [encoder] = useState(() => airgapSignatureEncoder({ signature, requestId }));
  return <FramedQr encoder={encoder} {...props} />;
}
