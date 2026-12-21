import { useEffect, useRef, useState } from "react";
import type { PointsSharePrompt, PointsWalletScore, RuntimePort, WalletSummary } from "@gleam/core";
import { useT, type TFunction } from "../../../i18n";
import { usePlatform } from "../../../app-platform/context";
import {
  useMarkSeatsSeen,
  useMarkShareSeen,
  usePointsRevealSeen,
  usePointsSeatsSeen,
  usePointsShareSeen,
} from "./usePoints";

export type SharePromptKind = "gainedSeat" | PointsSharePrompt;

export interface SharePromptState {
  score: PointsWalletScore;
  shareSeen: readonly PointsSharePrompt[];
  seatsSeen: number | undefined;
  revealSeen: boolean;
}

/**
 * A new invite comes first because it is news and time-bound, then the
 * last seat, then the join moment. The join prompt is skipped when the
 * founding reveal already offered the invite link.
 */
export function pickSharePrompt({ score, shareSeen, seatsSeen, revealSeen }: SharePromptState): SharePromptKind | null {
  const seats = score.seatsLeft;
  if (seats === null) return null;
  if (seatsSeen !== undefined && seats > seatsSeen) return "gainedSeat";
  if (seats === 1 && !shareSeen.includes("lastSeat")) return "lastSeat";
  if (score.foundingNumber !== null && !revealSeen && !shareSeen.includes("joined")) return "joined";
  return null;
}

export interface PromptContent {
  text: string;
}

function promptContent(kind: SharePromptKind, t: TFunction): PromptContent {
  switch (kind) {
    case "gainedSeat":
      return { text: t("points.promptGainedSeat") };
    case "lastSeat":
      return { text: t("points.promptLastSeat") };
    case "joined":
      return { text: t("points.promptJoined") };
  }
}

export interface SharePromptArgs {
  runtime: RuntimePort;
  wallet: WalletSummary;
  score: PointsWalletScore | null;
}

export interface ActiveSharePrompt extends PromptContent {
  kind: SharePromptKind;
  finish: () => void;
}

/**
 * Opening the screen records the seat count as seen, which clears the
 * toolbar dot; the prompt stays for this visit, and a named prompt
 * returns until the member copies the invite link from it.
 */
export function useSharePrompt({ runtime, wallet, score }: SharePromptArgs): ActiveSharePrompt | null {
  const t = useT();
  const seats = score?.seatsLeft ?? null;
  const ready = usePlatform().buildInfo.foundingGate && seats !== null;
  const shareSeen = usePointsShareSeen(runtime, ready);
  const seatsSeen = usePointsSeatsSeen(runtime, ready);
  const revealSeen = usePointsRevealSeen(runtime, ready);
  const markSeats = useMarkSeatsSeen(runtime);
  const markShare = useMarkShareSeen(runtime);
  const [shown, setShown] = useState<SharePromptKind | null>(null);

  const loaded = score !== null && ready && shareSeen.isSuccess && seatsSeen.isSuccess && revealSeen.isSuccess;
  const pick = loaded
    ? pickSharePrompt({
        score,
        shareSeen: shareSeen.data[wallet.id] ?? [],
        seatsSeen: seatsSeen.data[wallet.id],
        revealSeen: revealSeen.data.includes(wallet.id),
      })
    : null;

  useEffect(() => {
    if (shown === null && pick !== null) setShown(pick);
  }, [pick, shown]);

  const recorded = useRef(false);
  useEffect(() => {
    if (!loaded || recorded.current || seats === null) return;
    recorded.current = true;
    if (seatsSeen.data[wallet.id] !== seats) markSeats.mutate({ walletId: wallet.id, seats });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `markSeats.mutate` is stable.
  }, [loaded, seats, seatsSeen.data, wallet.id]);

  const kind = shown ?? pick;
  if (kind === null || score === null) return null;
  return {
    kind,
    ...promptContent(kind, t),
    finish: () => {
      if (kind !== "gainedSeat") markShare.mutate({ walletId: wallet.id, prompt: kind });
    },
  };
}
