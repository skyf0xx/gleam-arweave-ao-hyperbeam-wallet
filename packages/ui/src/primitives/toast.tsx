import { cn } from "./cn";

/** Not a stack or queue. Callers hold at most one toast in local state and replace it on the next one. */
export interface ToastProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  multiline?: boolean;
  className?: string;
}

export function Toast({ message, actionLabel, onAction, multiline, className }: ToastProps) {
  return (
    <div
      role="status"
      className={cn(
        "pointer-events-auto absolute inset-x-3.5 bottom-3.5 flex items-center justify-between gap-3 rounded-lg bg-foreground px-3.5 py-3 text-label text-background shadow-lg",
        className,
      )}
    >
      <span className={cn("min-w-0 flex-1", multiline ? "break-words" : "truncate")}>{message}</span>
      {actionLabel && onAction ? (
        <button type="button" onClick={onAction} className="flex-shrink-0 font-semibold underline-offset-2 hover:underline">
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
