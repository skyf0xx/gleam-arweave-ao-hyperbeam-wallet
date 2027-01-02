import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { useT } from "../../../i18n";
import { knownSite, SiteAvatar, siteLabel, useAppList } from "../../browser";

export interface DappsViewProps {
  onBack: () => void;
}

export function DappsView({ onBack }: DappsViewProps) {
  const t = useT();
  const apps = useAppList();
  const sites = apps.flatMap((app) => {
    const site = knownSite(app.url, apps);
    return site ? [{ ...site, icon: app.icon, mono: app.mono }] : [];
  });

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("browser.dapps")} onBack={onBack} />
      <ul className="flex flex-col px-5 py-4">
        {sites.map((site) => (
          <li key={site.url}>
            <a
              href={site.url}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-14 items-center gap-3 rounded-xl py-2 hover:bg-hover active:bg-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground"
            >
              <SiteAvatar host={site.host} icon={site.icon} mono={site.mono} />
              <span className="min-w-0 flex-1 truncate text-body font-semibold text-foreground">{siteLabel(site)}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
