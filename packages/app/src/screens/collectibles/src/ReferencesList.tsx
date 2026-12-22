import type { Reference } from "@gleam/core";
import { useT } from "../../../i18n";

export interface ReferencesListProps {
  references: Reference[] | undefined;
}

/** A reference's target and offset name come off the network, so they render as plain text and never as a link. */
export function ReferencesList({ references }: ReferencesListProps) {
  const t = useT();
  if (!references || references.length === 0) return null;
  return (
    <section aria-label={t("collectibles.references")} className="flex flex-col gap-4 pt-6">
      <h2 className="text-label font-medium text-muted">{t("collectibles.references")}</h2>
      {references.map((reference) => (
        <article key={reference.id} className="flex flex-col gap-2 rounded-xl bg-mist p-3">
          {reference.target ? (
            <Field label={t("collectibles.pointsTo")}>
              <span dir="ltr" className="break-all font-mono text-caption text-foreground">
                {reference.target}
              </span>
            </Field>
          ) : null}
          {reference.offsetName ? (
            <Field label={t("collectibles.offsetName")}>
              <span dir="ltr" className="break-all font-mono text-caption text-foreground">
                {reference.offsetName}
              </span>
            </Field>
          ) : null}
          {reference.updates.length > 0 ? (
            <Field label={t("collectibles.referenceUpdates")}>
              <ol className="flex flex-col gap-1">
                {reference.updates.map((update) => (
                  <li key={update.id} dir="ltr" className="break-all font-mono text-caption text-foreground">
                    {update.target}
                  </li>
                ))}
              </ol>
            </Field>
          ) : null}
        </article>
      ))}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-label text-muted">{label}</span>
      {children}
    </div>
  );
}
