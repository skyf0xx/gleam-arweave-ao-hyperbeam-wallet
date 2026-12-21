import type { RefObject } from "react";
import type { PortfolioHistoryRange, WalletSummary } from "@gleam/core";
import { BackIcon } from "@gleam/ui/src/primitives/icons.tsx";
import { usePlatform } from "../../../app-platform/context";
import { useT } from "../../../i18n";
import { AccountPill } from "./AccountPill";
import { GlobeIcon, SettingsIcon } from "./homeIcons";

/**
 * One of the home header's two states. When shown, it sits in the row.
 * When hidden, it lifts out to the row's left edge (or elsewhere, with
 * `inset`), faded and unreachable. Opacity and a 4px rise animate, so a
 * swap always looks like the same cross-fade and small lift.
 */
function headerLayer(shown: boolean, inFlow: string, inset?: string) {
  const place = inset ?? "left-5";
  return {
    "aria-hidden": shown ? undefined : true,
    inert: !shown,
    className: [
      "items-center transition-[opacity,translate] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
      inset ? `absolute top-4 bottom-2.5 flex justify-center phone:inset-y-0 ${place}` : shown ? inFlow : `absolute top-4 bottom-2.5 phone:inset-y-0 ${place} ${inFlow}`,
      shown ? "opacity-100 starting:translate-y-1 starting:opacity-0" : "pointer-events-none translate-y-1 opacity-0",
    ].join(" "),
  };
}

export interface HomeHeaderProps {
  wallet: WalletSummary;
  headerRef: RefObject<HTMLDivElement | null>;
  collapsed: boolean;
  summary: { value: string; percent: string; change: number; range: PortfolioHistoryRange } | null;
  returnHome: () => void;
  onOpenWalletSwitcher: () => void;
  onOpenSettings: () => void;
  onOpenBrowser?: () => void;
}

export function HomeHeader({
  wallet,
  headerRef,
  collapsed: headerCollapsed,
  summary,
  returnHome,
  onOpenWalletSwitcher,
  onOpenSettings,
  onOpenBrowser,
}: HomeHeaderProps) {
  const t = useT();
  const { dappBrowser } = usePlatform().capabilities;

  return (
    <div ref={headerRef} className="gleam-frost-bar relative sticky top-[var(--inset-top)] z-30 flex items-center justify-between gap-2.5 bg-background px-5 pb-2.5 pt-4 phone:h-16 phone:py-0">
      <span {...headerLayer(headerCollapsed, "flex flex-shrink-0")}>
        <button
          type="button"
          aria-label={t("mainScreen.back")}
          onClick={returnHome}
          className="-ml-2 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-foreground phone:-ml-3 phone:h-11 phone:w-11"
        >
          <BackIcon />
        </button>
      </span>
      <span {...headerLayer(!headerCollapsed, "flex min-w-0 max-w-[calc(100%-6rem)]")}>
        <AccountPill wallet={wallet} onOpenWalletSwitcher={onOpenWalletSwitcher} />
      </span>

      {summary ? (
        <span {...headerLayer(headerCollapsed, "", onOpenBrowser ? "inset-x-24" : "inset-x-14")}>
          <button
            type="button"
            onClick={returnHome}
            className="flex min-w-0 flex-1 items-baseline justify-center gap-1.5 text-label tabular-nums text-muted phone:min-h-11 phone:items-center"
          >
            <span className="truncate font-semibold text-foreground">
              {summary.value}
            </span>{" "}
            <span className="font-semibold" style={{ color: summary.change >= 0 ? "var(--color-positive)" : "var(--color-negative)" }}>
              {summary.percent}
            </span>{" "}
            <span>{summary.range}</span>
          </button>
        </span>
      ) : null}

      <div className="gleam-round-buttons flex flex-shrink-0 items-center phone:-mr-3">
        {onOpenBrowser ? (
          <button
            type="button"
            aria-label={dappBrowser ? t("mainScreen.browser") : t("browser.dapps")}
            onClick={onOpenBrowser}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-foreground phone:h-11 phone:w-11 gleam-frost-round"
          >
            <GlobeIcon />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={t("mainScreen.settings")}
          onClick={onOpenSettings}
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-foreground phone:h-11 phone:w-11 gleam-frost-round"
        >
          <SettingsIcon />
        </button>
      </div>
    </div>
  );
}
