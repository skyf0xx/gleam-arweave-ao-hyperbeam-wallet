import { useUiLabels } from "../../labels";

export function WatchOnlyBadge() {
  const { watchOnly } = useUiLabels();
  return (
    <span className="flex-shrink-0 rounded-full bg-mist px-2 py-0.5 text-caption font-medium text-muted">{watchOnly}</span>
  );
}
