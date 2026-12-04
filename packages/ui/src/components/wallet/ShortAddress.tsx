import { chunkAddress } from "@gleam/core";
import { cn } from "../../primitives/cn";

export interface ShortAddressProps {
  address: string;
  /** Chunks kept at each end. */
  ends?: 1 | 2;
  /** `quiet` sits beside a name, a step dimmer than an address that is the row's own text. */
  tone?: "default" | "quiet";
  className?: string;
}

const TONES = {
  default: { end: "text-foreground", inner: "text-muted" },
  quiet: { end: "text-muted", inner: "text-faint" },
} as const;

/**
 * An address's ends, cut on the same 4-character chunks as
 * `MemorableAddress`, so the short form reads as a slice of the whole one.
 * The end chunks keep the whole form's emphasis, and the cut is a faint mark
 * rather than a full-weight character. A copied selection is the raw text
 * of the chunks shown, without the mark.
 */
export function ShortAddress({ address, ends = 2, tone = "default", className }: ShortAddressProps) {
  const chunks = chunkAddress(address, null).flat();
  const colours = TONES[tone];
  if (chunks.length <= ends * 2) {
    return (
      <span translate="no" className={cn("font-mono", colours.end, className)}>
        {address}
      </span>
    );
  }
  const chunk = (index: number) => {
    const { text, emphasized } = chunks[index]!;
    return (
      <span key={index} className={emphasized ? colours.end : colours.inner}>
        {text}
      </span>
    );
  };
  return (
    <span translate="no" dir="ltr" className={cn("inline-flex items-baseline gap-[0.6ch] whitespace-nowrap font-mono", className)}>
      {Array.from({ length: ends }, (_, offset) => chunk(offset))}
      <span aria-hidden="true" className="select-none tracking-[-0.15em] text-faint">
        ···
      </span>
      {Array.from({ length: ends }, (_, offset) => chunk(chunks.length - ends + offset))}
    </span>
  );
}
