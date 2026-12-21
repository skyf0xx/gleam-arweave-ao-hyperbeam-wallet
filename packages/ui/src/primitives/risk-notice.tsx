import type { ReactNode } from "react";
import { cn } from "./cn";

/** No `tone` or `variant` prop. It always uses the warning palette, so no "safe" variant exists to pick by mistake. */
export interface RiskNoticeProps {
  children: ReactNode;
  icon?: boolean;
  className?: string;
}

export function RiskNotice({ children, icon = true, className }: RiskNoticeProps) {
  return (
    <div
      role="alert"
      className={cn("flex gap-2.5 rounded-md bg-warning-surface px-3.5 py-3", className)}
    >
      {icon ? (
        <span className="mt-px flex-shrink-0 text-warning">
          <WarningIcon />
        </span>
      ) : null}
      <div className="min-w-0 flex-1 text-label leading-snug text-foreground">{children}</div>
    </div>
  );
}

function WarningIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
