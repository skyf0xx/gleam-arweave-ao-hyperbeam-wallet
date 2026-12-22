import { useEffect, useState } from "react";
import { cn } from "./cn";
import { useUiLabels } from "../labels";

/**
 * Becomes true when `cached` goes from true to false. It stays true for the rest of the mount.
 * The one-shot `gleam-fresh` class plays its animation once when added.
 * Data never cached on this mount never gets it.
 */
export function useFreshAfterCache(cached: boolean): boolean {
  const [wasCached, setWasCached] = useState(cached);
  if (cached && !wasCached) setWasCached(true);
  return wasCached && !cached;
}

export interface LoadingBarProps {
  /** Background reads never show the bar. */
  active: boolean;
  className?: string;
}

export function LoadingBar({ active, className }: LoadingBarProps) {
  const labels = useUiLabels();
  // Stays mounted after a read ends. The bar fades out instead of cutting off.
  const [shown, setShown] = useState(active);
  useEffect(() => {
    if (active) setShown(true);
  }, [active]);
  return (
    <div
      role="status"
      aria-label={active ? labels.refreshing : undefined}
      className={cn("pointer-events-none fixed inset-x-0 top-[var(--inset-top)] z-50 h-px overflow-hidden", className)}
    >
      {shown ? (
        <div
          aria-hidden="true"
          onTransitionEnd={() => {
            if (!active) setShown(false);
          }}
          className={cn(
            "h-full w-full transition-opacity duration-300",
            active ? "opacity-100" : "opacity-0",
          )}
        >
          {/* This 1px box clips the divider's height and corner radius. */}
          <div className={"gleam-beam-divider gleam-loading-sweep w-full rounded-none"} />
        </div>
      ) : null}
    </div>
  );
}
