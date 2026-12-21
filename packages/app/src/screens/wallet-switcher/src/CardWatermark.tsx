// Multiply blend keeps the avatar's white from tinting the wash. Only its
// shapes show through. Dark mode inverts and un-rotates the hue to drop
// white under a screen blend instead.
// The caller needs `relative overflow-hidden`, with this as the first child and content after.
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
