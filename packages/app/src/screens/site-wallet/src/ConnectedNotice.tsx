import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { InlineError } from "@gleam/ui/src/primitives/inline-error.tsx";
import { usePlatform } from "../../../app-platform/context";
import { useT } from "../../../i18n";
import { errorText } from "../../../i18n/errors";
import { LocalizedRoot } from "../../../i18n/LocalizedRoot";
import { hostnameOf } from "../../../hostname";
import { applyStoredTheme } from "../../../theme";
import { SiteIcon } from "./SiteWalletCard";
import { useStopGleamOnSite } from "./useActiveSite";

export interface ConnectedNoticeProps {
  origin: string;
  favIconUrl: string | null;
  onClose?: () => void;
}

/**
 * The small window that opens the first time a site switched to Gleam
 * connects from a click. The site's button still names the other wallet,
 * so this says Gleam answered, and offers the way back.
 */
export function ConnectedNotice(props: ConnectedNoticeProps) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" }, mutations: { networkMode: "always" } } }),
  );
  return (
    <LocalizedRoot>
      <QueryClientProvider client={queryClient}>
        <ConnectedNoticeContent {...props} />
      </QueryClientProvider>
    </LocalizedRoot>
  );
}

function ConnectedNoticeContent({ origin, favIconUrl, onClose = () => window.close() }: ConnectedNoticeProps) {
  const t = useT();
  const { runtime } = usePlatform();
  const stop = useStopGleamOnSite(runtime);
  const host = hostnameOf(origin);

  useEffect(() => {
    void applyStoredTheme(runtime, () => undefined);
  }, [runtime]);

  return (
    <main className="flex min-h-screen flex-col gap-5 bg-background px-5 py-6 text-foreground">
      <div className="flex flex-col items-center gap-3 text-center">
        <SiteIcon origin={origin} favIconUrl={favIconUrl} size="lg" />
        <h1 className="text-h3 font-semibold">{t("siteWallet.noticeTitle")}</h1>
        <p className="text-body text-muted">{t("siteWallet.noticeBody", { site: host })}</p>
      </div>
      {stop.isError ? <InlineError className="text-center">{errorText(stop.error)}</InlineError> : null}
      <div className="mt-auto flex flex-col gap-2">
        <Button type="button" autoFocus onClick={onClose}>
          {t("siteWallet.noticeContinue")}
        </Button>
        <Button type="button" variant="secondary" disabled={stop.isPending} onClick={() => stop.mutate(origin, { onSuccess: onClose })}>
          {stop.isPending ? t("siteWallet.disconnecting") : t("siteWallet.disconnect")}
        </Button>
      </div>
    </main>
  );
}
