import type { MouseEvent, ReactNode } from "react";
import { cn } from "@gleam/ui/src/primitives/cn";

export interface CopyOnClickProps {
  onCopy: () => void;
  className?: string;
  children: ReactNode;
}

/**
 * An address a pointer copies with one click. The copy button beside it stays
 * the way to copy for a keyboard or screen reader, so this is only a larger
 * target. The text isn't selectable: a click copies all of it, and a click on
 * a button inside is that button's own.
 */
export function CopyOnClick({ onCopy, className, children }: CopyOnClickProps) {
  const handleClick = (event: MouseEvent<HTMLSpanElement>) => {
    if (event.target instanceof Element && event.target.closest("button")) return;
    onCopy();
  };
  return (
    <span className={cn("cursor-pointer select-none", className)} onClick={handleClick}>
      {children}
    </span>
  );
}
