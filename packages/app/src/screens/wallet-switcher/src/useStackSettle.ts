import { useLayoutEffect, useRef, type RefObject } from "react";

const SETTLE_MS = 240;
const EASE_OUT = "cubic-bezier(0.2, 0.7, 0.2, 1)";

// Animates each card from its old position to its new one, matched by
// `data-stack-key`, using only `transform`. The stack then reads as cards
// sliding into place, not a list redrawing, when the open card changes.
export function useStackSettle(container: RefObject<HTMLElement | null>, openKey: string | null): void {
  const lastTops = useRef(new Map<string, number>());
  const lastOpenKey = useRef(openKey);

  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const cards = Array.from(root.querySelectorAll<HTMLElement>("[data-stack-key]"));
    const previous = lastTops.current;
    const opened = lastOpenKey.current !== openKey;
    lastOpenKey.current = openKey;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, number>();
    for (const card of cards) {
      const key = card.dataset.stackKey!;
      const top = card.offsetTop;
      next.set(key, top);
      const before = previous.get(key);
      if (!opened || before === undefined || before === top || reduced || typeof card.animate !== "function") continue;
      card.animate([{ transform: `translateY(${before - top}px)` }, { transform: "translateY(0)" }], { duration: SETTLE_MS, easing: EASE_OUT });
    }
    lastTops.current = next;
  });
}
