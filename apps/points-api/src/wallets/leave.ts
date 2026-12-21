import {
  addressFromOwner,
  parseLeaveMessage,
  verifyPointsProof,
} from "@gleam/core/src/points/index.ts";
import type { z } from "zod";
import type { Db } from "../db";
import { isFresh, walletSigned } from "../request-fields";

export const leaveRequest = walletSigned;
export type LeaveRequest = z.infer<typeof leaveRequest>;

export type LeaveOutcome = { ok: true } | { ok: false; status: 400 | 401; error: string };



// Attestations stay. They are signed public records. Keeping them stops a wallet from attesting again after it leaves and rejoins.
export async function leave(db: Db, request: LeaveRequest, now: Date): Promise<LeaveOutcome> {
  const message = parseLeaveMessage(request.message);
  if (!message) return { ok: false, status: 400, error: "Malformed leave message." };
  if (!isFresh(message.issuedAt, now)) {
    return { ok: false, status: 401, error: "Leave message is stale." };
  }

  let ownsAddress = false;
  try {
    ownsAddress = (await addressFromOwner(request.owner)) === message.address;
  } catch {
    // An owner that is not base64url has no address.
  }
  if (!ownsAddress || !(await verifyPointsProof(request.proof, request.owner, request.message, request.signature))) return { ok: false, status: 401, error: "Wallet signature is invalid." };

  await db.transaction(async (tx) => {
    // Lock the devices before the wallet, as register does.
    // Otherwise a register could add a wallet to one of these devices between the delete and the cleanup.
    // The devices are sorted. Two leaves that share devices then lock them in the same order.
    const installs = await tx.query<{ device_id: string }>(
      "SELECT device_id FROM wallet_devices WHERE address = $1 ORDER BY device_id",
      [message.address],
    );
    const deviceIds = installs.rows.map((row) => row.device_id);
    for (const deviceId of deviceIds) await tx.query("SELECT 1 FROM devices WHERE id = $1 FOR UPDATE", [deviceId]);
    await tx.query("DELETE FROM wallets WHERE address = $1", [message.address]);
    if (deviceIds.length > 0) {
      await tx.query(
        `DELETE FROM devices d WHERE d.id = ANY($1::text[])
           AND NOT EXISTS (SELECT 1 FROM wallet_devices wd WHERE wd.device_id = d.id)`,
        [deviceIds],
      );
    }
  });
  return { ok: true };
}
