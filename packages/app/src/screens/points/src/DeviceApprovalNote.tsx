import { useT } from "../../../i18n";

export function DeviceApprovalNote() {
  const t = useT();
  return (
    <p role="status" className="text-center text-caption text-muted">
      {t("points.deviceApproval")}
    </p>
  );
}
