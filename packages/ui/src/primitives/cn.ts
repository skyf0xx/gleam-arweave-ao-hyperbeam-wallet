import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * `tailwind-merge` reads the custom `text-*` sizes as colors.
 * It then drops the earlier of two `text-*` classes, such as `text-background` beside `text-label`.
 * A separate font-size group stops that.
 * `cn.ui.test.ts` checks this list against `theme.css`.
 */
export const TYPE_SCALE_CLASSES = [
  "text-micro",
  "text-caption",
  "text-label",
  "text-body",
  "text-h3",
  "text-h2",
  "text-display-sm",
  "text-display",
  "text-display-lg",
] as const;

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [...TYPE_SCALE_CLASSES],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
