import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

const SWEEP_MS = 650;
const SWEEP_FRAME_MS = 66;
const SETTLE_GAPS_MS = [90, 160, 260] as const;
export const ANIMATED_NUMBER_DURATION_MS = SWEEP_MS + SETTLE_GAPS_MS.reduce((sum, gap) => sum + gap, 0);
export const ANIMATED_NUMBER_TINT_MS = 200;
const TINT_FADE_MS = 900;

/** A new figure under this relative change swaps in at once. A smaller tick looks like flicker. */
const MIN_TICK_CHANGE = 0.01;
const TINY = 1e-9;

const PLAIN_DECIMAL = /^-?\d+(?:\.(\d+))?$/;

function plainDecimalFormat(text: string): ((value: number) => string) | null {
  const match = PLAIN_DECIMAL.exec(text);
  if (!match) return null;
  const digits = match[1]?.length ?? 0;
  return (value) => value.toFixed(digits);
}

function plainDecimalStep(text: string): number | undefined {
  const match = PLAIN_DECIMAL.exec(text);
  return match ? 10 ** -(match[1]?.length ?? 0) : undefined;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

export type AnimatedNumberTrend = "up" | "down";

export interface AnimatedNumberProps {
  /** A float in display units, used only to draw the frames in between. Amounts stay atomic strings everywhere else. */
  value: number;
  text: string;
  format?: (value: number) => string;
  step?: number;
  /** A tick compares only like with like. A new identity swaps straight to the new text. */
  identity: string;
  cached: boolean;
}

export interface AnimatedFigure {
  text: string;
  trend: AnimatedNumberTrend | null;
}

/**
 * Ticks from the cached figure to the live one.
 * A new identity, a live-to-live change, a change under 1%, reduced motion,
 * or a `text` with no `format` swaps straight to the new text.
 */
export function useAnimatedNumber({ value, text, format, step, identity, cached }: AnimatedNumberProps): AnimatedFigure {
  const [frame, setFrame] = useState<string | null>(null);
  const [trend, setTrend] = useState<AnimatedNumberTrend | null>(null);
  const shownRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const previousRef = useRef({ identity, cached });
  const formatRef = useRef(format);
  formatRef.current = format;
  const stepRef = useRef(step);
  stepRef.current = step;

  useLayoutEffect(() => {
    const previous = previousRef.current;
    previousRef.current = { identity, cached };
    const from = previous.identity === identity && previous.cached && !cached ? shownRef.current : null;
    const formatFrame = formatRef.current ?? plainDecimalFormat(text);
    const cancel = () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
    cancel();
    setTrend(null);
    if (from === null || from === value || !Number.isFinite(from) || !Number.isFinite(value) || !formatFrame || prefersReducedMotion() || Math.abs(value - from) / Math.max(Math.abs(from), TINY) < MIN_TICK_CHANGE) {
      shownRef.current = value;
      setFrame(null);
      return;
    }

    const direction = Math.sign(value - from);
    const unit = stepRef.current ?? plainDecimalStep(text);
    const settle = unit !== undefined && Math.abs(value - from) > (SETTLE_GAPS_MS.length + 1) * unit
      ? SETTLE_GAPS_MS.map((_, index) => value - direction * (SETTLE_GAPS_MS.length - 1 - index) * unit)
      : [];
    const sweepTo = settle.length > 0 ? value - direction * SETTLE_GAPS_MS.length * unit! : value;
    const settleAt = SETTLE_GAPS_MS.reduce<number[]>((at, gap) => [...at, (at.at(-1) ?? SWEEP_MS) + gap], []);
    const end = settle.length > 0 ? settleAt.at(-1)! : SWEEP_MS;

    setFrame(formatFrame(from));
    let start: number | null = null;
    let lastPaint = 0;
    const tick = (now: number) => {
      start ??= now;
      const elapsed = now - start;
      if (elapsed >= end) {
        rafRef.current = null;
        shownRef.current = value;
        setFrame(null);
        setTrend(direction > 0 ? "up" : "down");
        return;
      }
      if (elapsed < SWEEP_MS) {
        if (elapsed - lastPaint >= SWEEP_FRAME_MS) {
          lastPaint = elapsed;
          setFrame(formatFrame(from + (sweepTo - from) * easeOutCubic(elapsed / SWEEP_MS)));
        }
      } else {
        const landed = settleAt.filter((at) => elapsed >= at).length - 1;
        setFrame(formatFrame(landed < 0 ? sweepTo : settle[landed]!));
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return cancel;
    // `text` follows `value`; only a new figure, identity or cached flip starts a tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, identity, cached]);

  useEffect(() => {
    if (trend === null) return;
    const timer = window.setTimeout(() => setTrend(null), ANIMATED_NUMBER_TINT_MS);
    return () => window.clearTimeout(timer);
  }, [trend]);

  return { text: frame ?? text, trend };
}

/** Tints a figure by its trend. It snaps to the tint, then fades back. */
export function animatedNumberTintStyle(trend: AnimatedNumberTrend | null): CSSProperties {
  if (trend === null) return { transition: `color ${TINT_FADE_MS}ms ease-out` };
  return { color: trend === "up" ? "var(--color-positive)" : "var(--color-negative)", transition: "none" };
}

/** `useAnimatedNumber` as an inline element. */
export function AnimatedNumber(props: AnimatedNumberProps) {
  const { text, trend } = useAnimatedNumber(props);
  return <span style={animatedNumberTintStyle(trend)}>{text}</span>;
}
