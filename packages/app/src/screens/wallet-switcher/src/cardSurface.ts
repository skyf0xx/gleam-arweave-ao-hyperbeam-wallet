// A bevel or drop shadow would smear a pale card's edge into a haze. The
// card is set apart from the page by its fill and a one-pixel hairline only.
export const CARD_EDGE =
  "shadow-[0_0_0_0.5px_rgba(15,23,42,0.07)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_0_0_1px_rgba(0,0,0,0.35)]";

export type CardWashKind = "closed" | "open" | "face";

// The avatar SVG is white plus three shades of one hue. Any non-white fill names that hue.
export function cardWash(avatarSvg: string, kind: CardWashKind): string {
  const shade = [...avatarSvg.matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((match) => match[1]!).find((fill) => fill.toLowerCase() !== "#ffffff");
  if (shade === undefined) return "var(--color-surface)";
  const mix = (percent: number) => `color-mix(in srgb, ${shade} ${percent}%, var(--color-surface))`;
  if (kind === "face") return `linear-gradient(160deg, ${mix(22)}, ${mix(16)})`;
  return kind === "open" ? `linear-gradient(160deg, ${mix(26)}, ${mix(10)})` : `linear-gradient(160deg, ${mix(4)} 30%, ${mix(14)})`;
}
