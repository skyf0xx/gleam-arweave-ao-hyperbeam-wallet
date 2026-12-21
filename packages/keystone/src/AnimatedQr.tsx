import { useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import type { UREncoder } from "@ngraveio/bc-ur";

export const QR_WIDTH = "max-w-[min(18rem,45dvh)]";
export interface AnimatedQrProps {
  encoder: UREncoder;
  intervalMs?: number;
  /** Called on each new frame with its position, from 1 to `total`. */
  onFrame?: (frame: { index: number; total: number }) => void;
  label: string;
}

/** Upper-cases the UR text to fit QR's alphanumeric mode, which packs far more densely than raw bytes. The decoder on the other side lower-cases it again. */
function qrPath(text: string): { path: string; size: number } {
  const qr = qrcode(0, "L");
  qr.addData(text.toUpperCase(), "Alphanumeric");
  qr.make();
  const count = qr.getModuleCount();
  let path = "";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  return { path, size: count };
}

/** A single-part UR stays still. Remount with a `key` to show a different encoder. */
export function AnimatedQr({ encoder, intervalMs = 300, onFrame, label }: AnimatedQrProps) {
  const [frame, setFrame] = useState(() => qrPath(encoder.nextPart()));
  const shown = useRef(1);
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  useEffect(() => {
    if (encoder.fragmentsLength <= 1) return;
    const timer = setInterval(() => {
      setFrame(qrPath(encoder.nextPart()));
      const total = encoder.fragmentsLength;
      onFrameRef.current?.({ index: (shown.current % total) + 1, total });
      shown.current += 1;
    }, intervalMs);
    return () => clearInterval(timer);
  }, [encoder, intervalMs]);

  return (
    // White in both themes: a QR needs dark modules on a light ground to scan.
    // The padding is a fixed 1rem quiet zone, not sized in modules, so a bar below can match its inset (`AirgapQr`).
    <div className={`mx-auto w-full ${QR_WIDTH} rounded-lg bg-white p-4`}>
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${frame.size} ${frame.size}`}
        shapeRendering="crispEdges"
        className="block aspect-square w-full"
      >
        <path d={frame.path} fill="#111111" />
      </svg>
    </div>
  );
}
