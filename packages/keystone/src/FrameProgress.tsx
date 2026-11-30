/** Past this many frames the segments get too thin to read, so the bar fills smoothly instead. */
const MAX_SEGMENTS = 12;

/**
 * How far through an animated QR's frames a scan or a display is: `done` of
 * `total`. `captioned={false}` keeps `label` as the bar's name only, for a
 * display, where the frame number means nothing to the person holding it.
 */
export function FrameProgress({ done, total, label, captioned = true }: { done: number; total: number; label: string; captioned?: boolean }) {
  const segments = total <= MAX_SEGMENTS ? total : 0;
  return (
    <div className="flex flex-col items-center gap-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="flex h-1 w-full max-w-[min(18rem,45dvh)] gap-1.5"
      >
        {segments > 0 ? (
          Array.from({ length: segments }, (_, index) => (
            <span key={index} className={`h-full flex-1 rounded-full ${index < done ? "bg-foreground" : "bg-mist"}`} />
          ))
        ) : (
          <span className="h-full w-full overflow-hidden rounded-full bg-mist">
            <span className="block h-full bg-foreground" style={{ width: `${(done / Math.max(total, 1)) * 100}%` }} />
          </span>
        )}
      </div>
      {captioned ? <p className="text-caption tabular-nums text-muted">{label}</p> : null}
    </div>
  );
}
