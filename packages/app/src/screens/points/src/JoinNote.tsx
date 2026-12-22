import { usePlatform } from "../../../app-platform/context";
import { sitePageUrl } from "@gleam/core";
import { useT } from "../../../i18n";

export function howItWorksUrl(version: string): string {
  return sitePageUrl("points", version);
}

export function gleamUrl(version: string): string {
  return sitePageUrl("gleam", version);
}

export function scanUrl(version: string): string {
  return sitePageUrl("scan", version);
}

/** The Points screen passes `withLink={false}` because its About section carries the link. */
export function JoinNote({ withLink = true }: { withLink?: boolean }) {
  const t = useT();
  const { version } = usePlatform().buildInfo;
  return (
    <p className="text-center text-caption text-faint">
      {t("points.joinNote")}
      {withLink ? (
        <>
          {" "}
          <a href={howItWorksUrl(version)} target="_blank" rel="noreferrer" className="underline hover:text-muted">
            {t("points.howToEarn")}
          </a>
        </>
      ) : null}
    </p>
  );
}
