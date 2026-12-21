import { cn } from "./cn";

/** Identity only. Never use the five-color beam as a warning signal. It has no `variant` or `tone` prop, so it can't be themed into a warning color. */
export interface BeamProps {
  className?: string;
}

export function Beam({ className }: BeamProps) {
  return <div role="presentation" className={cn("gleam-beam-divider w-full", className)} />;
}

export function BeamMark({ className }: BeamProps) {
  const segments = [
    "var(--color-beam-red)",
    "var(--color-beam-purple)",
    "var(--color-beam-sky)",
    "var(--color-beam-yellow)",
    "var(--color-beam-green)",
  ];
  return (
    <div role="presentation" className={cn("flex items-center gap-0.5", className)}>
      {segments.map((color, index) => (
        <span key={index} className="h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: color }} />
      ))}
    </div>
  );
}
