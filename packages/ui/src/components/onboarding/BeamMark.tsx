import { cn } from "../../primitives/cn";
import { Beam } from "../../primitives/beam";

/** The only place the beam shows at brand size. It reuses `Beam` instead of its own gradient. */
export interface BeamMarkProps {
  tagline?: string;
  animated?: boolean;
  className?: string;
}

export function BeamMark({ tagline, animated = false, className }: BeamMarkProps) {
  return (
    <div className={cn("flex flex-col items-center gap-[18px]", className)}>
      <Beam className={cn("w-10", animated && "gleam-beam-sweep")} />
      <div className="text-h2 font-bold tracking-[-0.015em] text-foreground">gleam</div>
      {tagline ? <div className="-mt-[10px] text-body text-muted">{tagline}</div> : null}
    </div>
  );
}
