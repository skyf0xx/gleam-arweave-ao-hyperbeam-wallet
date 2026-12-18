import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isValidArweaveAddress, type RuntimePort, type TokenBalance } from "@gleam/core";
import { LookalikeBadge, NetworkErrorBanner, TokenGlyph } from "@gleam/ui/src/components/wallet/index.ts";
import { Button } from "@gleam/ui/src/primitives/button.tsx";
import { ScreenHeader } from "@gleam/ui/src/primitives/screen-header.tsx";
import { InlineError } from "@gleam/ui/src/primitives/inline-error.tsx";
import { useLocale, useT } from "../../../i18n";
import { localizeAmount } from "../../main-screen/src/formatTokenAmount";
import { displayTicker, formatAtomicAsDisplay } from "../../main-screen/src/formatWinston";
import { walletQueryKeys } from "../../activity";
import { errorText } from "../../../i18n/errors";
import { InlineInput } from "@gleam/ui/src/primitives/inline-input.tsx";

/**
 * Adds a token by its process id, for one the wallet hasn't received yet.
 * Reached from the token list's edit mode, which hides, shows and ignores
 * the tokens already listed; it goes back there once the token is added.
 */
export interface ManageTokensViewProps {
  runtime: RuntimePort;
  address: string;
  onBack: () => void;
}


export function ManageTokensView({ runtime, address, onBack }: ManageTokensViewProps) {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const watchedQuery = useQuery({
    queryKey: walletQueryKeys.watchedTokens(address),
    queryFn: async () => {
      const [processIds, tokenBalances] = await Promise.all([
        runtime.send<{ address: string }, string[]>({ type: "getWatchedTokens", payload: { address } }),
        runtime.send<{ address: string }, TokenBalance[]>({ type: "getTokenBalances", payload: { address } }),
      ]);
      return { processIds, discovered: tokenBalances.filter((balance) => balance.source === "discovered") };
    },
  });
  const processIds = watchedQuery.data?.processIds ?? [];
  const discovered = watchedQuery.data?.discovered ?? [];
  const error = watchedQuery.isError ? errorText(watchedQuery.error) : null;
  const [newProcessId, setNewProcessId] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  // The id in the field now, so a preview that resolves after the field changed is dropped.
  const currentIdRef = useRef("");

  const invalidateBalances = () => {
    void queryClient.invalidateQueries({ queryKey: walletQueryKeys.balances(address) });
  };

  const previewMutation = useMutation({
    mutationFn: (processId: string) =>
      runtime.send<{ address: string; processId: string }, TokenBalance>({
        type: "previewWatchedToken",
        payload: { address, processId },
      }),
    onError: (caught, processId) => {
      if (currentIdRef.current === processId) setAddError(errorText(caught));
    },
  });
  const preview = previewMutation.data ?? null;
  const previewing = previewMutation.isPending;

  const handlePreview = (processId: string) => {
    if (!isValidArweaveAddress(processId)) {
      setAddError(t("manageTokens.badIdLength", { length: processId.length }));
      return;
    }
    if (processIds.includes(processId) || discovered.some((token) => token.processId === processId)) {
      setAddError(t("manageTokens.alreadyListed"));
      return;
    }

    setAddError(null);
    previewMutation.mutate(processId);
  };

  const addMutation = useMutation({
    mutationFn: (processId: string) =>
      runtime.send<{ address: string; processId: string }, TokenBalance>({ type: "addWatchedToken", payload: { address, processId } }),
    onSuccess: () => {
      invalidateBalances();
      void queryClient.invalidateQueries({ queryKey: walletQueryKeys.watchedTokens(address) });
      onBack();
    },
    onError: (caught) => setAddError(errorText(caught)),
  });
  const adding = addMutation.isPending || addMutation.isSuccess;

  const handleConfirmAdd = () => {
    if (preview) addMutation.mutate(preview.processId);
  };

  return (
    <div className="flex min-h-full flex-col">
      <ScreenHeader title={t("manageTokens.add")} onBack={onBack} />
      {error ? <NetworkErrorBanner onRetry={() => void watchedQuery.refetch()} retrying={watchedQuery.isFetching} /> : null}

      <div className="flex flex-1 flex-col px-6 phone:px-5 pb-6 pt-6 phone:pt-4">
        <div>
          <div className="flex flex-col gap-2 py-3.5">
            <InlineInput
              type="text"
              placeholder={t("manageTokens.placeholder")}
              value={newProcessId}
              onChange={(event) => {
                const processId = event.target.value.trim();
                currentIdRef.current = processId;
                setNewProcessId(event.target.value);
                setAddError(null);
                previewMutation.reset();
                // A whole id previews at once, pasted or typed; anything shorter waits for blur to explain itself.
                if (isValidArweaveAddress(processId)) void handlePreview(processId);
              }}
              onBlur={() => {
                const processId = newProcessId.trim();
                if (processId.length > 0 && !isValidArweaveAddress(processId)) void handlePreview(processId);
              }}
              className="w-full font-mono"
            />
            {addError ? (
              <InlineError as="span">
                {addError}
              </InlineError>
            ) : null}
            {previewing ? <TokenSkeletonRow className="py-1" /> : null}
            {preview ? (
              <div className="flex flex-col gap-1 py-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2.5 text-label font-semibold text-foreground">
                    {preview.logoUrl ? (
                      <TokenGlyph label={preview.ticker.slice(0, 2).toUpperCase()} tone={2} logoUrl={preview.logoUrl} />
                    ) : null}
                    <span className="truncate">
                      {displayTicker(preview.ticker)}
                      {preview.name && preview.name !== preview.ticker ? (
                        <span className="font-normal text-muted"> · {preview.name}</span>
                      ) : null}
                    </span>
                    {preview.lookalike ? <LookalikeBadge /> : null}
                  </span>
                  <span className="flex-shrink-0 font-mono text-label text-muted">
                    {preview.available === false ? t("manageTokens.unavailable") : localizeAmount(formatAtomicAsDisplay(preview.quantity, preview.denomination), locale)}
                  </span>
                </div>
                {preview.available === false ? (
                  <div className="flex flex-col gap-2 text-caption leading-snug text-muted" title={preview.unavailableReason ? errorText(preview.unavailableReason) : undefined}>
                    <p>{t("manageTokens.unreadable")}</p>
                    <p>{t("manageTokens.unreadableAdd")}</p>
                  </div>
                ) : null}
              </div>
            ) : null}
            {preview ? (
              <Button className="mt-1" disabled={adding} onClick={() => handleConfirmAdd()}>
                {adding
                  ? t("manageTokens.adding")
                  : preview.ticker === preview.processId
                    ? t("manageTokens.addToken")
                    : t("manageTokens.addNamed", { token: preview.ticker })}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Shaped like the rows on this screen (no glyph, no divider), with each
 * bar as tall as the text line it stands in for, so nothing moves when
 * the real row replaces it.
 */
function TokenSkeletonRow({ className = "py-3.5" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`flex items-center gap-2.5 ${className}`}>
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="w-16 rounded-md text-label gleam-shimmer">&nbsp;</span>
        <span className="w-28 rounded-md text-caption gleam-shimmer">&nbsp;</span>
      </span>
      <span className="w-12 rounded-md text-label gleam-shimmer">&nbsp;</span>
    </div>
  );
}
