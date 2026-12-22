/**
 * Characters that render as nothing but change how the text around them
 * looks. This includes bidi overrides and isolates, which can reorder
 * `100.0` into `0.001`; zero-width and other format characters; line
 * separators; and control codes other than tab, newline and carriage
 * return. It also catches invisible Hangul fillers, the combining
 * grapheme joiner, Khmer invisible characters and variation selectors.
 * These can make two different strings look the same. It also catches
 * every blank character besides the ordinary space, such as no-break
 * and ideographic spaces and the blank Braille pattern. These can pass
 * for a space or for nothing at all.
 */
// Combining marks come first. ESLint's no-misleading-character-class
// rule flags any character in this list that comes right after one.
const HIDDEN_CHARACTER = /(?![\t\n\r ])[\u034f\u17b4\u180b-\u180f\ufe00-\ufe0f\u{e0100}-\u{e01ef}\u17b5\p{Cf}\p{Cc}\p{Zs}\u2028\u2029\u115f\u1160\u3164\uffa0\u2800]/gu;

export type TextPart = string | { codePoint: string };

/** Splits `text` into plain runs and the hidden characters between them, each shown by its `U+` code point. */
export function escapeHiddenCharacters(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(HIDDEN_CHARACTER)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const hex = match[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
    parts.push({ codePoint: `U+${hex}` });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/**
 * Site-supplied text on an approval screen, shown as exactly the
 * characters that are signed. A hidden character shows as `<U+XXXX>`
 * instead of acting on the layout. The run is bidi-isolated, so it
 * can't reorder the labels beside it. Right-to-left letters still
 * render normally.
 */
export function UntrustedText({ text }: { text: string }) {
  return (
    <bdi dir="ltr">
      {escapeHiddenCharacters(text).map((part, index) =>
        typeof part === "string" ? (
          part
        ) : (
          <span key={index} className="text-warning">{`<${part.codePoint}>`}</span>
        ),
      )}
    </bdi>
  );
}
