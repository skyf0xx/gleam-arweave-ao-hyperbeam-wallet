import { useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import type { UREncoder } from "@ngraveio/bc-ur";

/** The QR card's width, for anything that should span it. */
export const QR_WIDTH = "max-w-[min(18rem,45dvh)]";
export interface AnimatedQrProps {
  encoder: UREncoder;
  intervalMs?: number;
  /** Called on each new frame, with its place in the cycle of `total` frames (from 1). */
  onFrame?: (frame: { index: number; total: number }) => void;
  label: string;
}

/**
 * One dark-module path for a QR of `text`. UR parts are upper-cased so
 * they fit QR's alphanumeric mode, which packs them much more densely
 * than bytes; the decoder on the other side lower-cases them again.
 */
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

/**
 * Cycles through the encoder's fountain-coded parts, one QR every
 * `intervalMs`. A single-part UR stays still. Remount it (with a `key`)
 * to show a different encoder.
 */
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
    // The padding is its quiet zone, fixed rather than in modules so a bar below can inset by the same 1rem (`AirgapQr`).
    // Width is capped by the height too: the QR is square, so on a short sheet a width-only cap pushes it off-screen.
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
