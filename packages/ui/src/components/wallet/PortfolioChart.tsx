import { formatPercent } from "../../format/currency";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { DisplayCurrency, HeaderStyle, PortfolioScope } from "@gleam/core";
import { currencyStep, formatCurrencyParts, formatCurrencyValue, HIDDEN_AMOUNT, type CurrencyValueParts } from "../../format/currency";
import { animatedNumberTintStyle, useAnimatedNumber } from "../../primitives/animated-number";
import { cn } from "../../primitives/cn";
import { useFreshAfterCache } from "../../primitives/loading-bar";
import { FigurePlaceholder } from "./FigurePlaceholder";
import { PortfolioChartEmptyLine } from "./PortfolioChartEmptyLine";
import { PortfolioChartHeadline } from "./PortfolioChartHeadline";
import { NetworkErrorBanner } from "./NetworkErrorBanner";
import { CHART_HEIGHT, CHART_WIDTH, chartCoordinates, downsample, toPolyline, toSmoothPath } from "./chart-path";
import { useUiLabels, useUiLocale } from "../../labels";

/**
 * Hand-rolled SVG, not a charting library, to keep the extension bundle small.
 *
 * The % change always uses `--color-positive` and `--color-negative`, never `--color-beam-red` or `--color-beam-green`, which are for identity only.
 * The line and area use `--color-chart-up` and `--color-chart-down` as raw CSS values. SVG attributes need a color value, not a class name.
 * `isPositive` picks them per render.
 * Dark mode maps both to the foreground, so only the figure shows which way it went.
 */
export interface PortfolioChartPoint {
  timestamp: number;
  value: number;
}

export type PortfolioChartRange = "24H" | "7D" | "1M" | "1Y" | "ALL";

const RANGE_TABS: PortfolioChartRange[] = ["24H", "7D", "1M", "1Y", "ALL"];

export interface PortfolioChartProps {
  points: PortfolioChartPoint[];
  currentValue: number;
  currency: DisplayCurrency;
  change: number;
  periodLabel: string;
  activeRange: PortfolioChartRange;
  onRangeChange: (range: PortfolioChartRange) => void;
  loading?: boolean;
  cached?: boolean;
  walletKey?: string;
  onRetry?: () => void;
  retrying?: boolean;
  scope?: PortfolioScope;
  onToggleScope?: () => void;
  headline?: CurrencyValueParts & { value?: number };
  masked?: boolean;
  onToggleMasked?: () => void;
  layout?: HeaderStyle;
  chartClassName?: string;
  className?: string;
}

const SCOPE_FLASH_MS = 2500;

const SPARKLINE_POINTS = 32;
const CHART_POINTS = 90;
const CHART_BOTTOM_INSET = 8;

export function rangeTabClass(selected: boolean): string {
  return cn(
    "rounded-md px-2.5 py-1 text-caption font-semibold phone:hit-target",
    selected
      ? "bg-mist text-foreground silica:bg-[#f9fbfd]"
      : "text-muted hover:text-foreground layered:text-faint",
  );
}

export function PortfolioChart({
  points,
  currentValue,
  currency,
  change,
  periodLabel,
  activeRange,
  onRangeChange,
  loading = false,
  cached = false,
  walletKey = "",
  onRetry,
  retrying,
  scope = "wallet",
  onToggleScope,
  headline,
  masked = false,
  onToggleMasked,
  layout = "full",
  chartClassName,
  className,
}: PortfolioChartProps) {
  const compact = layout === "compact";
  const minimal = layout === "minimal";
  const labels = useUiLabels();
  const locale = useUiLocale();
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const lastFlashRef = useRef("");
  useEffect(() => () => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
  }, []);

  const toggleScope = () => {
    if (!onToggleScope) return;
    const nextScope: PortfolioScope = scope === "all" ? "wallet" : "all";
    onToggleScope();
    setFlash(nextScope === "all" ? labels.chart.allWallets : labels.chart.thisWallet);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlash(null), SCOPE_FLASH_MS);
  };

  if (flash) lastFlashRef.current = flash;
  const isPositive = change >= 0;
  const isEmpty = currentValue === 0 && points.every((point) => point.value === 0);
  const showsHistory = loading || !isEmpty;
  const coords = chartCoordinates(downsample(points, compact ? SPARKLINE_POINTS : CHART_POINTS), compact ? undefined : CHART_BOTTOM_INSET);
  const linePoints = toPolyline(coords);
  const areaPoints = linePoints ? `0,${CHART_HEIGHT} ${linePoints} ${CHART_WIDTH},${CHART_HEIGHT}` : "";
  const smoothPath = toSmoothPath(coords);
  const smoothArea = smoothPath ? `${smoothPath}L${CHART_WIDTH} ${CHART_HEIGHT}L0 ${CHART_HEIGHT}Z` : "";
  const fillId = `portfolio-chart-fill-${useId()}`;
  const changeColorVar = isPositive ? "var(--color-positive)" : "var(--color-negative)";
  const lineColorVar = isPositive ? "var(--color-chart-up)" : "var(--color-chart-down)";
  const chartLineColorVar = isPositive ? "var(--color-chart-line-up)" : "var(--color-chart-line-down)";
  const totalText = masked ? HIDDEN_AMOUNT : formatCurrencyValue(currentValue, currency, locale);
  const totalParts = formatCurrencyParts(currentValue, currency, locale);
  const figureIdentity = `${walletKey}|${activeRange}|${scope}|${currency}`;
  const total = useAnimatedNumber({
    value: loading ? Number.NaN : currentValue,
    text: totalParts.amount,
    format: (value) => formatCurrencyParts(value, currency, locale).amount,
    step: currencyStep(currentValue, currency, locale),
    identity: figureIdentity,
    cached,
  });
  const headlineFigure = useAnimatedNumber({
    value: headline?.value ?? Number.NaN,
    text: headline?.amount ?? "",
    identity: `${figureIdentity}|${headline?.unit ?? ""}`,
    cached,
  });
  const fresh = useFreshAfterCache(cached) && !loading;
  const totalLabel = masked ? HIDDEN_AMOUNT : totalParts.unit ? `${total.text} ${totalParts.unit}` : total.text;
  const headlineParts: CurrencyValueParts = masked
    ? { amount: HIDDEN_AMOUNT }
    : headline
      ? { amount: headlineFigure.text, unit: headline.unit }
      : { amount: total.text, unit: totalParts.unit };
  const headlineTrend = masked ? null : headline ? headlineFigure.trend : total.trend;
  const changeBadge = (
    <span className="relative text-label font-semibold tabular-nums">
      <span
        aria-hidden={flash ? true : undefined}
        className={cn("transition-opacity duration-300", flash && "opacity-0")}
        style={{ color: changeColorVar }}
      >
        {formatPercent(change, locale)}
      </span>
      <span
        aria-live="polite"
        className={cn("pointer-events-none absolute left-0 top-0 whitespace-nowrap text-muted transition-opacity duration-300", !flash && "opacity-0")}
      >
        {flash ?? lastFlashRef.current}
      </span>
    </span>
  );

  const nextRange = RANGE_TABS[(RANGE_TABS.indexOf(activeRange) + 1) % RANGE_TABS.length]!;
  const changeNote = minimal ? (
    <>
      {changeBadge}
      <button
        type="button"
        onClick={() => onRangeChange(nextRange)}
        className={cn(
          "-mx-1 cursor-pointer rounded-md px-1 text-label tabular-nums text-muted transition-opacity duration-300 hover:text-foreground focus-visible:outline-2 focus-visible:outline-foreground phone:hit-target",
          flash && "opacity-0",
        )}
      >
        {activeRange}
      </button>
    </>
  ) : (
    changeBadge
  );

  const figures = (
    <div className={cn("flex min-w-0 flex-col gap-0.5", fresh && "gleam-fresh")}>
      <div className="flex items-baseline gap-2.5">
        <PortfolioChartHeadline parts={headlineParts} trend={headlineTrend} masked={masked} onToggle={onToggleMasked} placeholder={loading && headline === undefined} />
        {headline === undefined && showsHistory ? changeNote : null}
      </div>
      {headline !== undefined ? (
        <div className="flex items-baseline gap-2.5">
          <span className="text-label tabular-nums text-muted" style={animatedNumberTintStyle(masked ? null : total.trend)}>
            {loading ? <FigurePlaceholder>{totalLabel}</FigurePlaceholder> : totalLabel}
          </span>
          {showsHistory ? changeNote : null}
        </div>
      ) : null}
    </div>
  );

  const chart = (
    <ChartArea onToggle={onToggleScope ? toggleScope : undefined} scope={scope} compact={compact} className={chartClassName} actionLabel={scope === "all" ? labels.chart.showThisWallet : labels.chart.showAllWallets}>
      {loading ? (
        <div className="h-full w-full gleam-shimmer rounded-md opacity-60" />
      ) : points.length === 0 ? (
        <div className="flex h-full w-full items-center justify-center text-caption text-faint">
          {labels.chart.noChartData}
        </div>
      ) : isEmpty ? (
        <PortfolioChartEmptyLine />
      ) : (
        <div className="relative h-full w-full overflow-hidden rounded-b-[5px] layered:overflow-visible layered:rounded-none">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          preserveAspectRatio="none"
          width="100%"
          height="100%"
          role="img"
          aria-label={labels.chart.summary(totalText, formatPercent(change, locale), periodLabel)}
        >
          {compact ? null : (
            <>
              <defs>
                <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={lineColorVar} style={{ stopOpacity: "var(--chart-fill-top)" }} />
                  <stop offset="0.75" stopColor={lineColorVar} style={{ stopOpacity: "var(--chart-fill-end)" }} />
                </linearGradient>
              </defs>
              <polygon className="layered:hidden" points={areaPoints} fill={`url(#${fillId})`} stroke="none" />
              <path className="hidden layered:inline silica:hidden" d={smoothArea} fill={`url(#${fillId})`} stroke="none" />
            </>
          )}
          <polyline
            className="layered:hidden"
            points={linePoints}
            fill="none"
            stroke={lineColorVar}
            strokeWidth={1.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            className="hidden layered:inline"
            d={smoothPath}
            fill="none"
            stroke={chartLineColorVar}
            strokeOpacity={0.85}
            strokeWidth={1.75}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        </div>
      )}
    </ChartArea>
  );

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {onRetry ? (
        <NetworkErrorBanner onRetry={onRetry} retrying={retrying} className="phone:mx-0 phone:mt-0" />
      ) : minimal ? (
        <div className="flex items-stretch gap-4">
          <div className="min-w-0">{figures}</div>
          {onToggleScope ? (
            <button
              type="button"
              onClick={toggleScope}
              aria-pressed={scope === "all"}
              aria-label={scope === "all" ? labels.chart.showThisWallet : labels.chart.showAllWallets}
              className="min-w-0 flex-1 cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            />
          ) : null}
        </div>
      ) : compact ? (
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">{figures}</div>
          {chart}
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            {figures}
            {chart}
          </div>
          {isEmpty && <div className="text-center text-caption text-faint">{labels.chart.valueWillAppear}</div>}
        </>
      )}

      {minimal || !showsHistory ? null : (
        <div role="tablist" aria-label={labels.chart.rangeTabs} className="flex items-center gap-1 phone:-mx-2.5">
          {RANGE_TABS.map((range) => (
            <button
              key={range}
              type="button"
              role="tab"
              aria-selected={range === activeRange}
              onClick={() => onRangeChange(range)}
              className={rangeTabClass(range === activeRange)}
            >
              {range}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface ChartAreaProps {
  onToggle?: () => void;
  scope: PortfolioScope;
  compact: boolean;
  actionLabel: string;
  className?: string;
  children: ReactNode;
}

function ChartArea({ onToggle, scope, compact, actionLabel, className, children }: ChartAreaProps) {
  const size = cn(compact ? "h-8 w-32 flex-shrink-0" : cn("h-16 w-full phone:[@media(max-height:700px)]:h-12", className));
  if (!onToggle) return <div className={size}>{children}</div>;

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={scope === "all"}
      aria-label={actionLabel}
      className={cn(
        size,
        "block cursor-pointer rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
      )}
    >
      {children}
    </button>
  );
}
