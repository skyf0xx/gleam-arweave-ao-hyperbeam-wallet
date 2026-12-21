import { useEffect, useRef, useState, type RefObject } from "react";
import { bindTouchGesture } from "./touch-gesture";

/** Finger travel is damped by this fraction. The pull feels like stretching. */
const RESISTANCE = 0.6;
const MAX_PULL_PX = 96;
/** Movement needed before the direction is judged. Smaller movement is ignored. */
const DIRECTION_SLOP_PX = 6;

export const PULL_TO_REFRESH_THRESHOLD_PX = 64;
/** The longest the spinner stays up. After that, the screen's own loading cues take over, and the page can pull again. */
export const PULL_TO_REFRESH_MAX_HOLD_MS = 8_000;

export interface UsePullToRefreshOptions {
  /** The gesture only runs while the window is scrolled to the top. */
  target: RefObject<HTMLElement | null>;
  /** A pull released while a refresh is pending is ignored, up to `PULL_TO_REFRESH_MAX_HOLD_MS`. */
  onRefresh: () => Promise<unknown>;
  threshold?: number;
}

export interface PullToRefreshState {
  pull: number;
  refreshing: boolean;
  /** True while a finger drags. The indicator follows it without easing. */
  dragging: boolean;
}

type Phase = "idle" | "undecided" | "pulling" | "ignored";

/**
 * Pull-down-to-refresh from raw touch events.
 * The phone layout sets `overscroll-behavior: none`. The browser then has no native pull.
 * Active only inside `[data-layout="phone"]`. The popup and side panel lack it.
 */
export function usePullToRefresh({
  target,
  onRefresh,
  threshold = PULL_TO_REFRESH_THRESHOLD_PX,
}: UsePullToRefreshOptions): PullToRefreshState {
  const [state, setState] = useState<PullToRefreshState>({ pull: 0, refreshing: false, dragging: false });
  const refreshRef = useRef(onRefresh);
  const refreshingRef = useRef(false);

  useEffect(() => {
    refreshRef.current = onRefresh;
  });

  useEffect(() => {
    const element = target.current;
    if (!element?.closest('[data-layout="phone"]')) return;

    let phase: Phase = "idle";
    let startX = 0;
    let startY = 0;
    let pull = 0;

    const reset = () => {
      phase = "idle";
      pull = 0;
    };

    const onStart = (event: TouchEvent) => {
      reset();
      if (refreshingRef.current || event.touches.length !== 1 || window.scrollY > 0) {
        phase = "ignored";
        return;
      }
      const touch = event.touches[0]!;
      startX = touch.clientX;
      startY = touch.clientY;
      phase = "undecided";
    };

    const onMove = (event: TouchEvent) => {
      if (phase === "idle" || phase === "ignored") return;
      const touch = event.touches[0];
      if (!touch) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (phase === "undecided") {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < DIRECTION_SLOP_PX) return;
        // A sideways or upward start belongs to the page, such as carousels and normal scrolling.
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) {
          phase = "ignored";
          return;
        }
        phase = "pulling";
      }
      // Cancels only a gesture this hook owns. Other moves stay passive.
      if (event.cancelable) event.preventDefault();
      pull = Math.min(Math.max(dy, 0) * RESISTANCE, MAX_PULL_PX);
      setState({ pull, refreshing: false, dragging: true });
    };

    const onEnd = () => {
      const wasPulling = phase === "pulling";
      const reached = pull >= threshold;
      reset();
      if (!wasPulling) return;
      if (!reached || refreshingRef.current) {
        setState({ pull: 0, refreshing: refreshingRef.current, dragging: false });
        return;
      }
      refreshingRef.current = true;
      setState({ pull: threshold, refreshing: true, dragging: false });
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(holdTimer);
        refreshingRef.current = false;
        setState({ pull: 0, refreshing: false, dragging: false });
      };
      const holdTimer = window.setTimeout(settle, PULL_TO_REFRESH_MAX_HOLD_MS);
      try {
        refreshRef.current().then(settle, settle);
      } catch {
        settle();
      }
    };

    return bindTouchGesture(element, { onStart, onMove, onEnd });
  }, [target, threshold]);

  return state;
}
