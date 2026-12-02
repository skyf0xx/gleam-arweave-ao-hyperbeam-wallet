/** A toolbar badge fits about four characters. A decimal point is narrow enough not to count. */
const BADGE_GLYPHS = 4;
const SUFFIXES = ["", "K", "M", "B", "T"];

const glyphs = (text: string) => text.replace(/[.,]/g, "").length;

/** `value` in at most `budget` glyphs without a suffix: fewer decimals as the integer part grows, no leading zero below 1. */
function plain(value: number, budget: number): string | null {
  const integerDigits = value >= 1 ? String(Math.floor(value)).length : 0;
  for (let decimals = Math.max(0, budget - integerDigits); decimals >= 0; decimals--) {
    let text = value.toFixed(decimals);
    // A carry (0.9996 → "1.000") can add a digit, so the loop tries fewer decimals.
    if (text.startsWith("0.")) text = text.slice(1);
    if (text.includes(".")) text = text.replace(/\.?0+$/, "");
    if (glyphs(text) <= budget) return text === "" ? "0" : text;
  }
  return null;
}

/** `value` as 1.2K, 12K, 123K, 1.2M and so on, in at most `budget` glyphs. */
function compact(value: number, budget: number): string | null {
  let scaled = value;
  let unit = 0;
  while (scaled >= 999.5 && unit < SUFFIXES.length - 1) {
    scaled /= 1000;
    unit++;
  }
  const rounded = Math.round(scaled * 10) / 10;
  const text = rounded < 10 ? rounded.toFixed(1).replace(/\.0$/, "") : String(Math.round(scaled));
  const result = `${text}${SUFFIXES[unit]}`;
  return glyphs(result) <= budget ? result : null;
}

function fit(value: number, budget: number): string | null {
  return plain(value, budget) ?? compact(value, budget);
}

/**
 * A price or total as the few characters a toolbar badge has room for:
 * `12.34`, `.52`, `1.2K`, `123K`. It carries no currency symbol, since
 * there are too many to tell apart in four characters; the display
 * currency is implied. Empty for a value that can't be shown, which clears
 * the badge.
 */
export function formatTickerText(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "";
  return fit(value, BADGE_GLYPHS) ?? "";
}
