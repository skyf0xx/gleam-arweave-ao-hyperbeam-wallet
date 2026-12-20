import { DEFAULT_TOKEN_REGISTRY } from "./token-sources";

/**
 * Whether a token found on-chain (not added by the user) presents itself
 * as a registered token. A process's ticker and name are whatever its
 * spawner wrote, so a stranger's "AO", "A0", "wAR" or "АО" (Cyrillic) is
 * an impersonation, not AO.
 */
// Code points that render as nothing: soft hyphen, joiners, direction marks, BOM.
const INVISIBLE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0xad, 0xad],
  [0x34f, 0x34f],
  [0x61c, 0x61c],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180e, 0x180e],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2064],
  [0x206a, 0x206f],
  [0xfeff, 0xfeff],
];

function isInvisible(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return INVISIBLE_RANGES.some(([from, to]) => code >= from && code <= to);
}
const COMBINING = /\p{M}/gu;

// Latin, digit and Cyrillic/Greek lookalikes folded onto one letter.
const LOOKALIKES: Record<string, string> = {
  "0": "o",
  "1": "l",
  i: "l",
  "|": "l",
  "!": "l",
  "а": "a",
  "о": "o",
  "р": "p",
  "е": "e",
  "с": "c",
  "α": "a",
  "ο": "o",
  "ρ": "p",
  // Confusable letters outside the Cyrillic/Greek set: U+0251 LATIN SMALL
  // LETTER ALPHA, U+0275 LATIN SMALL LETTER BARRED O, U+0585 ARMENIAN
  // SMALL LETTER OH, U+051D CYRILLIC SMALL LETTER WE (drawn as the Latin w
  // in common sans fonts). NFKC does not fold them, so the strip below
  // would delete them instead of folding them.
  "\u0251": "a",
  "\u0275": "o",
  "\u0585": "o",
  "\u051D": "w",
};

/** A wrapped or bridged form of a registered token (wAR, wAO). */
const WRAPPED_PREFIX = /^w(?=..)/;

/** The label without invisible characters, accents or case. */
function bareLabel(label: string): string {
  return label
    .normalize("NFKC")
    .split("")
    .filter((char) => !isInvisible(char))
    .join("")
    .normalize("NFD")
    .replace(COMBINING, "")
    .toLowerCase();
}

export function normalizeTokenLabel(label: string): string {
  return bareLabel(label)
    .split("")
    .map((char) => LOOKALIKES[char] ?? char)
    .join("")
    .replace(/[^a-z0-9]/g, "");
}

// LOOKALIKES can't list every letter drawn like a Latin one. These scripts
// are mostly such letters, and a word mixing Latin with another script is
// how the rest get in, so either marks a label as an impersonation.
const LATIN_LOOKALIKE_SCRIPT = /[\p{Script=Lisu}\p{Script=Cherokee}\p{Script=Coptic}]/u;
const LATIN = /\p{Script=Latin}/u;
const NON_LATIN_LETTER = /(?!\p{Script=Latin})\p{L}/u;

function looksLatinButIsNot(bare: string): boolean {
  if (LATIN_LOOKALIKE_SCRIPT.test(bare)) return true;
  return bare.split(/\s+/).some((word) => LATIN.test(word) && NON_LATIN_LETTER.test(word));
}

const PROTECTED = new Set(
  DEFAULT_TOKEN_REGISTRY.flatMap((token) => [token.ticker, token.name]).map(normalizeTokenLabel),
);

type TokenLabels = { ticker: string | null; name: string | null };

function namesRegisteredToken(label: string): boolean {
  const normalized = normalizeTokenLabel(label);
  return PROTECTED.has(normalized) || PROTECTED.has(normalized.replace(WRAPPED_PREFIX, ""));
}

/**
 * Whether the ticker or name folds onto a registered token's: a copy, not
 * a near miss. Gleam refuses to add such a token and leaves it out of
 * discovered balances.
 */
export function copiesRegisteredToken(token: TokenLabels): boolean {
  return [token.ticker, token.name].some((label) => label !== null && namesRegisteredToken(label));
}

/** `copiesRegisteredToken`, or a label in a script drawn like Latin, which is shown as a lookalike. */
export function impersonatesRegisteredToken(token: TokenLabels): boolean {
  return [token.ticker, token.name].some(
    (label) => label !== null && (looksLatinButIsNot(bareLabel(label)) || namesRegisteredToken(label)),
  );
}
