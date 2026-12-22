import { cn } from "../../primitives/cn";

/** Drawn through an `<img>` data URI, never injected into the DOM. A bad `svgMarkup` can only break the picture. */
export interface AccountAvatarProps {
  svgMarkup: string;
  label: string;
  size?: number;
  className?: string;
}

/** Draws a cut gem, not a tile. */
const FACETED = "polygon(50% 0%, 79% 10%, 95% 35%, 95% 65%, 79% 90%, 50% 100%, 21% 90%, 5% 65%, 5% 35%, 21% 10%)";

export function AccountAvatar({ svgMarkup, label, size = 28, className }: AccountAvatarProps) {
  return (
    // clip-path would cut off a CSS border.
    // The border is an outer gem. A second gem, 1px smaller, sits inside it.
    <span
      role="img"
      aria-label={label}
      className={cn("inline-flex shrink-0 bg-line p-px", className)}
      style={{ width: size, height: size, clipPath: FACETED }}
    >
      <span
        className="block h-full w-full overflow-hidden bg-background"
        style={{ clipPath: FACETED, padding: Math.max(1, Math.round(size * 0.05)) }}
      >
        <img
          src={`data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`}
          alt=""
          draggable={false}
          className="block h-full w-full"
          style={{ clipPath: FACETED }}
        />
      </span>
    </span>
  );
}
