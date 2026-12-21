import { useEffect, useState } from "react";
import { cn } from "../../primitives/cn";
import { useCachedLogo } from "./logo-cache";

/** Neutral colors only. Never use the five-color beam for a token glyph. */
export interface TokenGlyphProps {
  label: string;
  tone?: 1 | 2 | 3 | 4;
  logoUrl?: string | null;
  className?: string;
}

/** Tones 2-4 are literal colors. `tokens/theme.css` has no glyph-tone scale. */
const TONE_CLASSES: Record<1 | 2 | 3 | 4, string> = {
  1: "bg-foreground text-background",
  2: "bg-[#52525b] text-white",
  3: "bg-[#8a8a8f] text-white",
  4: "bg-[#d4d4d8] text-foreground",
};

export function TokenGlyph({ label, tone = 1, logoUrl, className }: TokenGlyphProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  useEffect(() => setFailedUrl(null), [logoUrl]);
  const src = useCachedLogo(logoUrl);
  // In dark mode the logo sits on a plate, faded a little. A white logo would glare on the dark sheet.
  const imageClass = cn("h-[30px] w-[30px] flex-shrink-0 rounded-lg bg-mist object-cover layered:p-[3px] dark:opacity-90", className);

  if (logoUrl && logoUrl !== failedUrl) {
    // Reading the device cache takes a moment. Show a blank tile until then, not the letters.
    if (src === undefined) return <div aria-hidden="true" className={imageClass} />;
    return (
      <img
        src={src ?? logoUrl}
        alt=""
        aria-hidden="true"
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(logoUrl)}
        className={imageClass}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-[30px] w-[30px] flex-shrink-0 items-center justify-center rounded-lg text-micro font-bold tracking-[-0.02em]",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {label}
    </div>
  );
}
