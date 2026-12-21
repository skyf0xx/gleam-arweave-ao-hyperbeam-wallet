import type { ClipboardEvent, ReactNode } from "react";
import { chunkAddress } from "@gleam/core";
import { cn } from "../../primitives/cn";
import { AccountAvatar } from "./AccountAvatar";

export interface MemorableAddressProps {
  address: string;
  /** `null` uses the default middle chunks. */
  emphasisPick: number | null;
  avatarSvg?: string;
  /** `confirm` is the last check before signing. It uses a larger size and heavier type. */
  tone?: "default" | "confirm";
  /** Goes in the grid's next cell, at the end of the last row. */
  trailing?: ReactNode;
  /** Marks chunks that differ from this address at the same position. */
  diffAgainst?: string;
  /** `positive` marks differences on the known side of a lookalike pair. Only the suspect address turns red. */
  diffTone?: "warning" | "positive";
  className?: string;
}

/** If seven chunks don't fit, the type shrinks instead of wrapping. Every address keeps one shape. A copied selection is the raw address text. The gaps are padding, not characters. */
export function MemorableAddress({
  address,
  emphasisPick,
  avatarSvg,
  tone = "default",
  trailing,
  diffAgainst,
  diffTone = "warning",
  className,
}: MemorableAddressProps) {
  const confirm = tone === "confirm";
  const chunks = chunkAddress(address, emphasisPick).flat();
  const otherChunks = diffAgainst === undefined ? null : chunkAddress(diffAgainst, emphasisPick).flat();

  const copyRawText = (event: ClipboardEvent<HTMLElement>) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;
    const inside = event.currentTarget.contains(selection.anchorNode) && event.currentTarget.contains(selection.focusNode);
    if (!inside) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", selection.toString().replace(/\s+/g, ""));
  };

  return (
    <span className={cn("flex w-full min-w-0 items-center gap-3", className)} onCopy={copyRawText}>
      {avatarSvg ? (
        <span aria-hidden="true" className="shrink-0">
          <AccountAvatar svgMarkup={avatarSvg} label="" size={confirm ? 36 : 28} />
        </span>
      ) : null}
      {/* eslint-disable-next-line gleam/type-scale -- 12.5px fits seven chunks on one line at confirm width. */}
      <span className={cn("@container flex min-w-0 flex-1 font-mono [justify-content:inherit]", confirm ? "text-[12.5px]" : "text-label")}>
        <span
          translate="no"
          className={cn(
            "grid min-w-0 grid-cols-[repeat(7,max-content)] gap-y-[3px] text-left leading-[1.75]",
            // Seven chunks with padding take 19.8em in monospace. The phone's tighter padding takes 19em.
            "text-[length:min(1em,calc(100cqw/19.8))] phone:text-[length:min(1em,calc(100cqw/19))]",
          )}
        >
          {chunks.map((chunk) => (
            <span
              key={chunk.index}
              data-emphasized={chunk.emphasized || undefined}
              className={cn(
                "whitespace-nowrap rounded-[4px] px-[0.35ch] phone:px-[0.25ch]",
                otherChunks && otherChunks[chunk.index]?.text !== chunk.text
                  ? diffTone === "positive"
                    ? "bg-positive/10 font-semibold text-positive"
                    : "bg-warning/10 font-semibold text-warning"
                  : chunk.emphasized
                  ? cn("bg-foreground/[0.07] text-foreground", confirm ? "font-semibold" : "font-medium")
                  : "text-muted",
              )}
            >
              {chunk.text}
            </span>
          ))}
          {/* No width. A touch-sized button overflows into the row's empty end instead of widening the column. */}
          {trailing ? <span className="flex h-[1.75em] w-0 items-center overflow-visible pl-[0.35ch]">{trailing}</span> : null}
        </span>
      </span>
    </span>
  );
}
