/**
 * A card's art: its avatar large and faint, cut off by the card's own corner
 * like a bank card's hologram. Multiply drops the avatar's white, so only its
 * shapes tint the wash. Dark mode inverts it and turns the hue back, so its
 * white goes black and drops out under screen instead.
 *
 * The card must be `relative overflow-hidden`, with the watermark its first
 * child and the content after it positioned, so the content paints on top.
 */
export function CardWatermark({ avatarSvg }: { avatarSvg: string }) {
  return (
    <img
      src={`data:image/svg+xml;utf8,${encodeURIComponent(avatarSvg)}`}
      alt=""
      aria-hidden="true"
      draggable={false}
      className="gleam-card-open pointer-events-none absolute -bottom-12 -right-10 h-40 w-40 rotate-[-12deg] opacity-[0.12] mix-blend-multiply dark:opacity-[0.10] dark:mix-blend-screen dark:invert dark:hue-rotate-180"
    />
  );
}
