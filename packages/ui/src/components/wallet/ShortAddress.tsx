import { chunkAddress } from "@gleam/core";
import { cn } from "../../primitives/cn";

export interface ShortAddressProps {
  address: string;
  /** Chunks kept at each end. */
  ends?: 1 | 2;
  /** `quiet` sits beside a name, one step dimmer than an address that is the row's main text. */
  tone?: "default" | "quiet";
  className?: string;
}

const TONES = {
  default: { end: "text-foreground", inner: "text-muted" },
  quiet: { end: "text-muted", inner: "text-faint" },
} as const;

/** Cuts on the same 4-character chunks as `MemorableAddress`. The short form is a slice of the full one. */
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
