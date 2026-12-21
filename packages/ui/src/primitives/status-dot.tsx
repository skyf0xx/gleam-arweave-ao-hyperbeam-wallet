import { cn } from "./cn";

/** Only `positive`, `warning` or `muted`. Never a beam color, since status isn't an identity moment. */
export interface StatusDotProps {
  label: string;
  tone?: "positive" | "warning" | "muted";
  className?: string;
}

const toneClass: Record<NonNullable<StatusDotProps["tone"]>, string> = {
  positive: "bg-positive",
  warning: "bg-warning",
  muted: "bg-faint",
};

export function StatusDot({ label, tone = "positive", className }: StatusDotProps) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 flex-shrink-0 rounded-full", toneClass[tone])} />
      <span className="text-caption text-faint">{label}</span>
    </span>
  );
}
