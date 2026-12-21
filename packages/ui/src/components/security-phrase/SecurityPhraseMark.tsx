import type { SecurityPhrase } from "@gleam/core";
import { cn } from "../../primitives/cn";
import { SecurityPhraseIcon } from "./SecurityPhraseIcon";
import { useUiLabels } from "../../labels";

export interface SecurityPhraseMarkProps {
  phrase: SecurityPhrase;
  iconSvg: string;
  /** `stacked` shows on the unlock screen. `inline` shows in a header or a settings row. */
  layout?: "stacked" | "inline";
  label?: (word: string) => string;
  className?: string;
}

/** Gleam's own screens show this. A web page can't draw it, so a missing mark is the warning sign. */
export function SecurityPhraseMark({ phrase, iconSvg, layout = "inline", label, className }: SecurityPhraseMarkProps) {
  const labels = useUiLabels();
  const stacked = layout === "stacked";
  return (
    <div
      role="img"
      aria-label={(label ?? labels.securityPhrase)(phrase.word)}
      className={cn(stacked ? "flex flex-col items-center gap-1.5" : "inline-flex items-center gap-2", className)}
    >
      <SecurityPhraseIcon svgMarkup={iconSvg} size={stacked ? 44 : 22} />
      <span className={cn("text-label", stacked ? "font-medium text-muted" : "font-semibold text-foreground")}>
        {phrase.word}
      </span>
    </div>
  );
}
