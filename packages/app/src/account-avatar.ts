import { Avatar, Style } from "@dicebear/core";
import shapes from "@dicebear/styles/shapes.json";
import { securityPhraseSeed } from "@gleam/core";

const shapesStyle = new Style(shapes);

/**
 * Each avatar uses one colour family: three shades of the same hue on a
 * white tile. One hue per tile keeps each avatar calm. The variety shows
 * across a list, where the families together echo the beam. Shades are
 * matched in lightness across families. No family looks heavier than
 * another.
 */
const FAMILIES = [
  { shapes: ["#765bb6", "#9c82e2", "#ccbbff"] },
  { shapes: ["#3f6bbf", "#6593eb", "#a4c8ff"] },
  { shapes: ["#007dab", "#00a6d5", "#7ad5f8"] },
  { shapes: ["#008781", "#00afa8", "#71dcd6"] },
  { shapes: ["#17843f", "#4aad65", "#98daa5"] },
  { shapes: ["#b27a00", "#dfa635", "#eac07a"] },
  { shapes: ["#b14a31", "#dd7257", "#ffb09b"] },
  { shapes: ["#a8477a", "#d46ea1", "#f9add0"] },
] as const;

/** A cheap, stable hash (FNV-1a) that picks the family from the same seed dicebear draws from. */
function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * An address's avatar, drawn locally. Three large shapes tell two
 * addresses apart at 24px better than a pattern would.
 *
 * The seed mixes in the user's security phrase. Someone grinding a
 * lookalike address can't predict the avatar it will get. The phrase is
 * the same on every device the user sets it on, so avatars match across
 * devices. They change only when the phrase is set or changed.
 */
export function generateAccountAvatarSvg(address: string, securityPhraseWord: string | null): string {
  const seed = securityPhraseWord === null ? address : `${securityPhraseSeed(securityPhraseWord)}:${address}`;
  const family = FAMILIES[hashSeed(seed) % FAMILIES.length]!;
  return new Avatar(shapesStyle, {
    seed,
    backgroundColor: ["#ffffff"],
    shape1Color: [...family.shapes],
    shape2Color: [...family.shapes],
    shape3Color: [...family.shapes],
  }).toString();
}
