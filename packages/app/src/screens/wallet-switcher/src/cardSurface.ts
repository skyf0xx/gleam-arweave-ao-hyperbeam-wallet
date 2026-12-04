// How a wallet card is drawn, shared by the switcher's stack and the wallet's own page.

/**
 * A card is told from the page and from the card it covers by its fill and
 * a faint hairline outline, one device pixel on a retina screen, not a lift.
 * In light mode the card sits flat: a lit top rim reads as a bevel and a
 * blurred shadow makes it float, and either one smears a pale card's edge
 * into a haze.
 * Dark mode keeps a dim rim, since a bright one on a dark ground reads as a
 * border again.
 */
export const CARD_EDGE =
  "shadow-[0_0_0_0.5px_rgba(15,23,42,0.07)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_0_0_1px_rgba(0,0,0,0.35)]";

/** A closed card in the stack, the open one, or the card alone at the head of a wallet's own page. */
export type CardWashKind = "closed" | "open" | "face";

/**
 * A card takes its avatar's colour, mixed into the surface so text keeps its
 * contrast in every theme. A closed card's colour is faint, gathering in its far corner;
 * the open card is washed all over, so it stands apart. The face card has no
 * outline, so its wash stays nearly even and its palest corner is still a
 * clear shade off the page. The avatar is white plus three shades of one
 * hue, and any of the shades names the hue.
 */
export function cardWash(avatarSvg: string, kind: CardWashKind): string {
  const shade = [...avatarSvg.matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((match) => match[1]!).find((fill) => fill.toLowerCase() !== "#ffffff");
  if (shade === undefined) return "var(--color-surface)";
  const mix = (percent: number) => `color-mix(in srgb, ${shade} ${percent}%, var(--color-surface))`;
  if (kind === "face") return `linear-gradient(160deg, ${mix(22)}, ${mix(16)})`;
  // A closed card is tinted all over, faintly, so on a light page it is a shade off the page rather than an outline.
  return kind === "open" ? `linear-gradient(160deg, ${mix(26)}, ${mix(10)})` : `linear-gradient(160deg, ${mix(4)} 30%, ${mix(14)})`;
}
