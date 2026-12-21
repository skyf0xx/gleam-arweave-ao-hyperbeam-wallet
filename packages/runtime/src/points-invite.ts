import type { InviteRedeemResult, InviteUnlock, StoragePort } from "@gleam/core";
import type { SiteMessage } from "./dispatch/methods";
import { POINTS_MEMBERSHIPS_KEY, membershipsOf } from "./handlers/points";

export interface InviteRedeemer {
  getInviteUnlock(): Promise<InviteUnlock | null>;
  redeemInvite(code: string): Promise<InviteUnlock>;
}

/** A code that arrives after a wallet already joined is ignored. The server only credits an install's first wallet. */
export async function redeemSiteInvite(
  { code }: SiteMessage<"gleam-points:invite">,
  storage: StoragePort,
  redeemer: InviteRedeemer,
): Promise<{ ok: true; redeem: InviteRedeemResult }> {

  if (Object.keys(membershipsOf(await storage.get<unknown>(POINTS_MEMBERSHIPS_KEY))).length > 0) {
    return { ok: true, redeem: (await redeemer.getInviteUnlock())?.result ?? "ok" };
  }

  return { ok: true, redeem: (await redeemer.redeemInvite(code)).result };
}
