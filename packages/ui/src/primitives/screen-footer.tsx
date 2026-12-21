import type { ReactNode } from "react";
import { cn } from "./cn";

/** Use `pinned={false}` for an irreversible action. On the phone the footer scrolls with the content. The warning above it then stays on screen with the button. */
export interface ScreenFooterProps {
  children: ReactNode;
  className?: string;
  pinned?: boolean;
}

export function ScreenFooter({ children, className, pinned = true }: ScreenFooterProps) {
  return (
    <div className={cn("gleam-footer mt-auto flex w-full flex-col gap-3 phone:mt-auto phone:w-auto", !pinned && "gleam-footer-flow", className)}>
      {children}
    </div>
  );
}
