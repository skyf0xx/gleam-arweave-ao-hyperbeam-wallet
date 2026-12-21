import * as React from "react";
import { cn } from "../../primitives/cn";
import { MemorableAddress } from "./MemorableAddress";
import { useUiLabels } from "../../labels";
import { CheckIcon, CopyIcon } from "../../primitives/copy-icons";
import { useCopiedFlag } from "../../primitives/use-copy";

const HOLD_MS = 500;

/** The caller handles `onCopy`: the clipboard write and any telemetry. This component only shows "Copied" afterwards. */
export interface AddressDisplayProps {
  address: string;
  emphasisPick?: number | null;
  onCopy: () => void;
  copiedDurationMs?: number;
  labels?: AddressDisplayLabels;
  /** Under a silica lens, it drops its own edge and fill. The lens holds it. */
  onLens?: boolean;
  className?: string;
}

export interface AddressDisplayLabels {
  copied: string;
  copy: (address: string) => string;
}

export function AddressDisplay({
  address,
  emphasisPick = null,
  onCopy,
  copiedDurationMs = 2000,
  labels: labelsProp,
  onLens = false,
  className,
}: AddressDisplayProps) {
  const contextLabels = useUiLabels();
  const labels = labelsProp ?? contextLabels.addressDisplay;
  const { copied, flash } = useCopiedFlag(copiedDurationMs);
  const holdRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const heldRef = React.useRef(false);

  React.useEffect(() => {
    return () => {
      if (holdRef.current) clearTimeout(holdRef.current);
    };
  }, []);

  const handleCopy = () => {
    onCopy();
    flash();
  };

  const stopHold = () => {
    if (holdRef.current) clearTimeout(holdRef.current);
    holdRef.current = null;
  };
  const startHold = () => {
    heldRef.current = false;
    stopHold();
    holdRef.current = setTimeout(() => {
      heldRef.current = true;
      handleCopy();
    }, HOLD_MS);
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <button
        type="button"
        onClick={() => {
          // The release that ends a long press also clicks.
          if (heldRef.current) {
            heldRef.current = false;
            return;
          }
          handleCopy();
        }}
        onPointerDown={startHold}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        // Otherwise a hold selects the text or opens the system menu.
        onContextMenu={(event) => event.preventDefault()}
        aria-label={copied ? labels.copied : labels.copy(address)}
        className={cn(
          "flex w-full select-none items-center justify-center gap-3 rounded-lg border border-line bg-foreground/[0.03] px-4 py-3 transition-colors [-webkit-touch-callout:none] hover:bg-foreground/[0.05] focus:outline-none focus-visible:border-foreground",
          !onLens && "gleam-hover-frost",
          onLens && "silica:border-transparent silica:bg-transparent silica:hover:bg-hover silica:focus-visible:border-foreground",
        )}
      >
        <MemorableAddress address={address} emphasisPick={emphasisPick} className="justify-center" />
        <span aria-hidden="true" className={cn("flex-shrink-0", copied ? "text-positive" : "text-faint")}>
          {copied ? <CheckIcon /> : <CopyIcon />}
        </span>
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? labels.copied : ""}
      </span>
    </div>
  );
}
