import { useId, type ReactNode } from "react";
import { cn } from "./cn";

export interface SelectRowOption<T extends string> {
  value: T;
  label: string;
  description?: string;
}

export function SelectRow<T extends string>({
  title,
  value,
  options,
  disabled,
  onChange,
}: {
  title: string;
  value: T;
  options: SelectRowOption<T>[];
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  const id = useId();
  const descriptionId = useId();
  const description = options.find((option) => option.value === value)?.description;
  return (
    <div className="flex w-full items-center justify-between gap-3 py-3.5">
      <span className="flex min-w-0 flex-col gap-0.5">
        <label htmlFor={id} className="text-label font-semibold text-foreground">
          {title}
        </label>
        {description ? (
          <span id={descriptionId} className="text-caption text-muted">
            {description}
          </span>
        ) : null}
      </span>
      {/* The select is invisible over a copy of its label. On the phone, fields are 16px. iOS doesn't zoom on focus at that size. */}
      <div className="relative shrink-0">
        <select
          id={id}
          aria-describedby={description ? descriptionId : undefined}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value as T)}
          className="peer absolute inset-0 z-10 w-full cursor-pointer appearance-none opacity-0 disabled:cursor-default"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span
          aria-hidden="true"
          className="block rounded-md py-1 pl-2 pr-5 text-right text-label text-muted peer-enabled:peer-hover:bg-hover peer-enabled:peer-hover:text-foreground peer-focus-visible:bg-hover peer-disabled:opacity-60"
        >
          {options.find((option) => option.value === value)?.label}
        </span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-faint"
        >
          <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}

export function ToggleRow({
  title,
  description,
  checked,
  disabled,
  compact = false,
  onToggle,
}: {
  title: string;
  description?: string;
  checked: boolean;
  disabled: boolean;
  compact?: boolean;
  onToggle: () => void;
}) {
  const id = useId();
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "-mx-3 flex w-[calc(100%+1.5rem)] items-center justify-between gap-3 rounded-lg px-3 text-left hover:enabled:bg-hover phone:active:enabled:bg-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-foreground disabled:opacity-60",
        compact ? "pb-3.5 pt-1" : "py-3.5",
      )}
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span id={`${id}-title`} className="text-label font-semibold text-foreground">
          {title}
        </span>
        {description ? (
          <span id={`${id}-description`} className="text-caption text-muted">
            {description}
          </span>
        ) : null}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors",
          checked ? "bg-foreground" : "bg-line",
        )}
      >
        <span
          className={cn(
            "inline-block h-4 w-4 transform rounded-full bg-background transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-[2px]",
          )}
        />
      </span>
    </button>
  );
}

export function SegmentedRow<T extends string>({
  title,
  value,
  options,
  disabled,
  onChange,
}: {
  title: string;
  value: T;
  options: SelectRowOption<T>[];
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  const titleId = useId();
  return (
    <div className="flex w-full items-center justify-between gap-3 py-2.5 phone:min-h-[3.75rem]">
      <span id={titleId} className="text-label font-semibold text-foreground">
        {title}
      </span>
      <div role="radiogroup" aria-labelledby={titleId} className="flex shrink-0 rounded-lg bg-mist p-0.5">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => {
                if (!selected) onChange(option.value);
              }}
              className={cn(
                "rounded-md px-3 py-1 text-caption font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground disabled:cursor-default",
                selected ? "gleam-frost-chip bg-background text-foreground shadow-sm" : "text-muted hover:enabled:text-foreground",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SettingsSectionTitle({ as: Tag = "div", children }: { as?: "div" | "h2"; children: ReactNode }) {
  return <Tag className="pb-1 text-label font-semibold uppercase tracking-[0.04em] text-muted">{children}</Tag>;
}

export function ActionRow({
  title,
  description,
  descriptionTone = "muted",
  trailing,
  onClick,
  disabled,
}: {
  title: ReactNode;
  description?: ReactNode;
  descriptionTone?: "muted" | "warning";
  trailing?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const content = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-label font-semibold text-foreground">{title}</span>
        {description ? (
          <span className={descriptionTone === "warning" ? "text-caption text-warning" : "text-caption text-muted"}>
            {description}
          </span>
        ) : null}
      </span>
      {trailing}
    </>
  );
  if (!onClick) return <div className="flex items-center gap-2.5 py-3.5 phone:min-h-[3.75rem] phone:py-2.5">{content}</div>;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-2.5 rounded-lg px-3 py-3.5 text-left hover:enabled:bg-hover phone:min-h-[3.75rem] phone:py-2.5 phone:active:enabled:bg-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-foreground disabled:opacity-60"
    >
      {content}
    </button>
  );
}
