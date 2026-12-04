import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { useT } from "../../../i18n";
import { shownHost } from "../../../hostname";
import { BUILT_IN_ICONS, BUILT_IN_SITES, knownSite, SiteAvatar } from "../../browser";

export interface DappsViewProps {
  onBack: () => void;
}

/**
 * The browser screen's built-in dApps, for a host with no page view of its
 * own: each opens in a new browser tab, where the provider reaches it. Both
 * screens read the one list, so a dApp added there shows here too.
 */
export function DappsView({ onBack }: DappsViewProps) {
  const t = useT();
  const sites = BUILT_IN_SITES.flatMap((url) => knownSite(url) ?? []);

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
              <SiteAvatar host={site.host} icon={BUILT_IN_ICONS[site.url]} />
              <span className="min-w-0 flex-1 truncate text-body font-semibold text-foreground">{shownHost(site.host)}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
