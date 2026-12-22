import { useEffect, useRef } from "react";
import { cn } from "@gleam/ui/src/primitives/cn.ts";
import { useT } from "../../../i18n";

export interface StandardAccountFieldProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onChange: (value: string) => void;
  /** Focusing the field picks its wallet. */
  onFocus: () => void;
  error?: string;
}

/** Most people want account 1, so the number stays tucked away until someone opens it. */
export function StandardAccountField({ open, onOpenChange, value, onChange, onFocus, error }: StandardAccountFieldProps) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const opening = useRef(false);

  useEffect(() => {
    if (open && opening.current) input.current?.focus();
    opening.current = false;
  }, [open]);

  if (!open) {
    return (
      <button
        type="button"
        aria-expanded={false}
        onClick={() => {
          opening.current = true;
          onOpenChange(true);
        }}
        className="flex h-7 items-center gap-1.5 self-start rounded-md text-label phone:hit-target"
      >
        <span className="text-foreground">{t("onboarding.accountName", { n: "1" })}</span>
        <span className="text-muted">{t("onboarding.accountDefault")}</span>
        <Chevron up={false} />
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2.5">
        <label htmlFor="standard-account" className="text-label text-muted">
          {t("onboarding.accountLabel")}
        </label>
        <input
          ref={input}
          id="standard-account"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          aria-invalid={error !== undefined}
          aria-describedby={error ? "standard-account-error" : undefined}
          onFocus={onFocus}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            "h-9 w-24 rounded-lg border border-line bg-background px-2.5 text-body tabular-nums text-foreground focus:border-foreground/25 focus:outline-none",
            error !== undefined && "border-warning",
          )}
        />
        <button
          type="button"
          aria-expanded
          aria-label={t("onboarding.accountHide")}
          onClick={() => onOpenChange(false)}
          className="ml-auto flex h-9 w-9 items-center justify-center rounded-md phone:hit-target"
        >
          <Chevron up />
        </button>
      </div>
      {error ? (
        <p id="standard-account-error" role="alert" className="text-caption leading-relaxed text-warning">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Chevron({ up }: { up: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="flex-none text-muted">
      <path
        d={up ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
