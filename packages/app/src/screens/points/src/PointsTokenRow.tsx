import { capabilitiesFor, type RuntimePort, type WalletSummary } from "@gleam/core";
import { TokenRow } from "@gleam/ui/src/components/wallet/TokenRow.tsx";
import { GLEAM_POINTS_ICON_URL } from "@gleam/ui/src/tokens/default-token-icons.ts";
import { useT } from "../../../i18n";
import { formatPoints, formatPointsCompact } from "./formatPoints";
import { usePointsStanding } from "./usePoints";

export interface PointsTokenRowProps {
  runtime: RuntimePort;
  wallet: WalletSummary;
  onOpen: () => void;
  showLogo?: boolean;
  className?: string;
}

export function PointsTokenRow({ runtime, wallet, onOpen, showLogo = true, className }: PointsTokenRowProps) {
  const t = useT();
  const standing = usePointsStanding(runtime, wallet);
  const amount =
    standing.status === "joined"
      ? t("points.pointsAmount", { amount: formatPointsCompact(standing.estimateAtomic) })
      : standing.status === "not-joined"
        ? capabilitiesFor(wallet.method).points
          ? t("points.signUp")
          : t("points.unavailable")
        : "—";
  const amountFull = standing.status === "joined" ? t("points.pointsAmount", { amount: formatPoints(standing.estimateAtomic) }) : undefined;

  return (
    <TokenRow
      glyph={{ label: "GLM" }}
      icon={showLogo ? <PointsIcon /> : undefined}
      name="Gleam Points"
      amount={amount}
      amountFull={amountFull !== amount ? amountFull : undefined}
      onClick={onOpen}
      className={className}
    />
  );
}

function PointsIcon() {
  return <img src={GLEAM_POINTS_ICON_URL} alt="" aria-hidden="true" className="h-[30px] w-[30px] flex-shrink-0 object-contain dark:opacity-90" />;
}
