import { useEffect, useRef } from "react";
import QRCodeStyling from "qr-code-styling";
import { cn } from "../../primitives/cn";
import { useUiLabels } from "../../labels";

export interface QrCodeProps {
  value: string;
  size?: number;
  label?: (value: string) => string;
  className?: string;
}

// Copies `--color-foreground` and `--color-beam-purple` from theme.css. qr-code-styling paints outside Tailwind, so it can't read CSS variables live.
const QR_FOREGROUND = "#111111";
const QR_BACKGROUND = "transparent";
const QR_ACCENT = "#8b12ff";

const LOGO_SRC = "/icon/128.png";
const LOGO_TIMEOUT_MS = 1500;

export function QrCode({ value, size = 176, label, className }: QrCodeProps) {
  const labels = useUiLabels();
  const containerRef = useRef<HTMLDivElement>(null);
  const qrRef = useRef<QRCodeStyling | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // The logo is decoration. qr-code-styling draws nothing if its image fails to load.
    // The code is built once the logo loads. If the logo can't load, the code is built without it.
    // A shell may not ship the asset, or its URL may answer with a page.
    let cancelled = false;
    let built = false;
    const build = (withLogo: boolean) => {
      if (cancelled || built) return;
      built = true;
      const qr = new QRCodeStyling({
        type: "svg",
        width: size,
        height: size,
        data: value,
        margin: 0,
        qrOptions: {
          errorCorrectionLevel: "H", // highest level. The embedded logo would otherwise break decoding.
        },
        ...(withLogo
          ? {
              image: LOGO_SRC,
              imageOptions: {
                imageSize: 0.16,
                margin: 4,
                hideBackgroundDots: true,
                // The default re-reads the logo over XHR to inline it. On iOS's `capacitor://` origin, the app's CSP
                // (`connect-src https:`) refuses that. The draw never finishes.
                saveAsBlob: false,
              },
            }
          : {}),
        dotsOptions: {
          type: "rounded",
          color: QR_FOREGROUND,
        },
        cornersSquareOptions: {
          type: "extra-rounded",
          color: QR_ACCENT,
        },
        cornersDotOptions: {
          type: "dot",
          color: QR_ACCENT,
        },
        backgroundOptions: {
          color: QR_BACKGROUND,
        },
      });

      qrRef.current = qr;
      container.replaceChildren();
      qr.append(container);
    };

    const probe = new Image();
    probe.onload = () => build(true);
    probe.onerror = () => build(false);
    probe.src = LOGO_SRC;
    // A hung request fires neither event. The code can't wait on a decoration.
    const timer = window.setTimeout(() => build(false), LOGO_TIMEOUT_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      probe.onload = null;
      probe.onerror = null;
      container.replaceChildren();
      qrRef.current = null;
    };
  }, [value, size]);

  return (
    // The cut lands on the plate's padding, clear of the code. The code has no margin of its own.
    <div className={cn("gleam-crystal-cut inline-flex", className)}>
      <div className="inline-flex items-center justify-center bg-white p-3 dark:bg-[#d9d9dd]">
        <div
          ref={containerRef}
          role="img"
          aria-label={(label ?? labels.qrCode)(value)}
          style={{ width: size, height: size }}
        />
      </div>
    </div>
  );
}
