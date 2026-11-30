import type { BackupProvider, BackupStatus, RuntimePort } from "@gleam/core";
import { SkeletonRow } from "@gleam/ui/src/components/wallet/index.ts";
import { ActionRow } from "@gleam/ui/src/primitives/setting-rows.tsx";
import { useT } from "../../../i18n";
import { useBackupStatus } from "../../backup/src/useBackup";
import { backupDriveName, backupSummary } from "../../backup/src/BackupView";

/** Security's Backup row: where the backup lives and how current it is. The Backup screen does the rest. */
/** `disabled` holds the row while Airgap mode pauses the backup. */
export function BackupSection({
  runtime,
  provider,
  onOpen,
  disabled = false,
}: {
  runtime: RuntimePort;
  provider: BackupProvider;
  onOpen: () => void;
  disabled?: boolean;
}) {
  const t = useT();
  const statusQuery = useBackupStatus(runtime);
  const status: BackupStatus | null = statusQuery.data ?? (statusQuery.isError ? { provider, enabled: false, lastBackupAt: null, problem: null } : null);

  const summary = status ? backupSummary(t, status) : "";
  const current = status?.enabled && status.problem === null;

  return (
    <div>
      {status === null ? (
        <SkeletonRow />
      ) : (
        <ActionRow
          title={t("backup.title")}
          description={disabled ? t("airgap.disabled") : current ? `${t("backup.lastBackup")} · ${summary}` : summary}
          descriptionTone={status.problem && !disabled ? "warning" : "muted"}
          disabled={disabled}
          onClick={onOpen}
          trailing={
            <>
              <span className="flex-shrink-0 text-label text-muted">{backupDriveName(provider)}</span>
              {disabled ? null : (
                <span aria-hidden="true" className="gleam-chevron flex-shrink-0 text-faint">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                    <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              )}
            </>
          }
        />
      )}
    </div>
  );
}
