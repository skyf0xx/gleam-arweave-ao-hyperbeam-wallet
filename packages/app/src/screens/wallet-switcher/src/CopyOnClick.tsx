import type { MouseEvent, ReactNode } from "react";
import { cn } from "@gleam/ui/src/primitives/cn";

export interface CopyOnClickProps {
  onCopy: () => void;
  className?: string;
  children: ReactNode;
}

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
