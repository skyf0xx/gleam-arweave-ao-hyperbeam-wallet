import { useId, useState } from "react";
import { useT } from "../../../i18n";

export function ReferralLine({ percent }: { percent: number }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const share = `${percent}%`;
  // The underlined phrase is its own message, so each language can place it.
  const [before, after = ""] = t("points.referralLine", { percent: share }).split("{friends}");
  return (
    <>
      <p className="mt-1.5 text-label text-muted">
        {before}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailId}
          onClick={() => setOpen((value) => !value)}
          className="underline decoration-dotted underline-offset-4 hover:text-foreground"
        >
          {t("points.referralFriends")}
        </button>
        {after}
      </p>
      {open ? (
        <p id={detailId} className="text-label text-muted">
          {t("points.referralDetail", { percent: share })}
        </p>
      ) : null}
    </>
  );
}
