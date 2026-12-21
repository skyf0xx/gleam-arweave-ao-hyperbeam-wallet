import type { ReactNode } from "react";
import { cn } from "./cn";

/** Never the warning-red accent: an empty state is not a problem state. */
export interface EmptyStateProps {
  message: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ message, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-1 flex-col items-center justify-center gap-2.5 px-6 py-12 text-center phone:px-0 phone:py-6", className)}>
      <p className="m-0 max-w-[260px] text-label text-muted">{message}</p>
      {action}
    </div>
  );
}
