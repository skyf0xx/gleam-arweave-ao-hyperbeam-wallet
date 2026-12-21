import type { ReactNode } from "react";
import { cn } from "../../primitives/cn";
import { useFreshAfterCache } from "../../primitives/loading-bar";
import { formatPercent } from "../../format/currency";
import { FigurePlaceholder } from "./FigurePlaceholder";
import { TokenGlyph, type TokenGlyphProps } from "./TokenGlyph";
import { LookalikeBadge } from "./LookalikeBadge";

export interface TokenRowProps {
  glyph: Pick<TokenGlyphProps, "label" | "tone" | "logoUrl">;
  /** Replaces the ticker glyph on a row that isn't a token, such as Gleam Points. `glyph.label` still names it for tests and snapshots. */
  icon?: ReactNode;
  name: string;
  lookalike?: boolean;
  amount: ReactNode;
  /** The full amount, when `amount` is shortened to a form like "1.2K". */
  amountFull?: string;
  value?: ReactNode;
  unitPrice?: string;
  change?: number;
  loading?: boolean;
  cached?: boolean;
  onClick?: () => void;
  className?: string;
}

function ChangeLine({ change }: { change: number }) {
  return (
    <div className="text-caption font-normal" style={{ color: change >= 0 ? "var(--color-positive)" : "var(--color-negative)" }}>
      {formatPercent(change)}
    </div>
  );
}

export function TokenRow({ glyph, icon, name, lookalike = false, amount, amountFull, value, unitPrice, change, loading = false, cached = false, onClick, className }: TokenRowProps) {
  const Component = onClick ? "button" : "div";
  const fresh = useFreshAfterCache(cached);
  const priced = unitPrice ? ` @ ${unitPrice}` : null;
  return (
    <Component
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "gleam-token-card flex w-full items-center gap-2.5 rounded-lg border-b border-line px-3.5 py-3 text-left last:border-b-0 phone:-mx-3 phone:w-[calc(100%+1.5rem)] phone:gap-3 phone:border-b-0 phone:px-3 phone:py-3.5 phone:[@media(max-height:700px)]:py-3",
        onClick && "cursor-pointer hover:bg-hover phone:active:bg-hover",
        className,
      )}
    >
      {icon ?? <TokenGlyph {...glyph} />}
      <div className="flex min-w-0 flex-1 flex-col gap-px">
        {lookalike ? (
          <div className="flex min-w-0 items-center gap-1.5 text-label font-semibold text-foreground">
            <span className="truncate">{name}</span>
            <LookalikeBadge />
          </div>
        ) : (
          <div className="truncate text-label font-semibold text-foreground">{name}</div>
        )}
        <div className={cn("text-caption tabular-nums text-muted", fresh && !loading && "gleam-fresh")} title={loading ? undefined : amountFull}>
          {loading ? (
            <FigurePlaceholder>{amount}</FigurePlaceholder>
          ) : amountFull ? (
            <>
              <span aria-hidden="true" className="phone:hidden">
                {amount}
                {priced}
              </span>
              <span className="sr-only phone:not-sr-only phone:block phone:truncate">{amountFull}{priced}</span>
            </>
          ) : (
            <>
              {amount}
              {priced}
            </>
          )}
        </div>
      </div>
      {value ? (
        <div className={cn("shrink-0 text-right text-label font-semibold tabular-nums text-foreground", fresh && !loading && "gleam-fresh", "phone:group-data-editing:invisible")}>
          {loading ? <FigurePlaceholder>{value}</FigurePlaceholder> : value}
          {change === undefined || loading ? null : <ChangeLine change={change} />}
        </div>
      ) : null}
    </Component>
  );
}
