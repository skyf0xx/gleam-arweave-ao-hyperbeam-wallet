import { useT } from "../i18n";

/** Stands in for data that can't be shown as text: its size, and why when it was too large to be sent. */
export function DataSize({ size, tooLarge }: { size: number; tooLarge?: boolean }) {
  const t = useT();
  return (
    <>
      <span className="font-mono text-caption text-foreground">{t("approval.bytes", { size: String(size) })}</span>
      {tooLarge ? <span className="text-caption leading-snug text-foreground">{t("approval.dataTooLarge")}</span> : null}
    </>
  );
}
