import {
  deviceKeyThumbprint,
  isValidInviteCode,
  normalizeInviteCode,
  parseRedeemMessage,
  verifyDeviceSignature,
} from "@gleam/core/src/points/index.ts";
import { z } from "zod";
import { queryNumber, type Db, type Queryable } from "../db";
import { deviceMessage, devicePublicKey, deviceSignature, isFresh } from "../request-fields";

export const MEMBER_CODE_SEATS = 3;
export const SEATS_PER_CONVERSION = 2;

// The balance before the floor at zero. A registered redemption gives a seat back. Leaving takes it away.
export const MEMBER_SEAT_BALANCE_SQL = `(${MEMBER_CODE_SEATS} + w.bonus_seats + (SELECT coalesce(sum(
     CASE WHEN EXISTS (SELECT 1 FROM wallet_devices x WHERE x.device_id = ir.device_id) THEN ${SEATS_PER_CONVERSION - 1} ELSE -1 END
   ), 0) FROM invite_redemptions ir WHERE ir.code = w.invite_code))`;

export function memberSeatsLeft(seatBalance: number, pointsPhase: 1 | 2): number | null {
  return pointsPhase === 1 ? Math.max(0, seatBalance) : null;
}

export type InviteCodeKind = "member" | "drop";

export type InviteCheck =
  | { exists: false; kind: null; seatsLeft: null }
  | { exists: true; kind: InviteCodeKind; seatsLeft: number | null };

export type RedeemResult = "ok" | "full" | "unknown";

const inviteCode = z.string().max(64).transform(normalizeInviteCode).refine(isValidInviteCode);

export const inviteCheckRequest = z.object({ code: inviteCode });

export const redeemRequest = z.object({ code: inviteCode, message: deviceMessage, signature: deviceSignature, devicePublicKey });
export type RedeemRequest = z.infer<typeof redeemRequest>;

export type RedeemOutcome =
  | { ok: true; result: RedeemResult; kind?: InviteCodeKind }
  | { ok: false; status: 400 | 401; error: string };



export async function checkInviteCode(db: Queryable, code: string, pointsPhase: 1 | 2): Promise<InviteCheck> {
  const found = await seatsForCode(db, code, pointsPhase, false);
  return found ? { exists: true, ...found } : { exists: false, kind: null, seatsLeft: null };
}

export async function redeemInviteCode(
  db: Db,
  request: RedeemRequest,
  now: Date,
  pointsPhase: 1 | 2,
): Promise<RedeemOutcome> {
  const message = parseRedeemMessage(request.message);
  if (!message) return { ok: false, status: 400, error: "Malformed redeem message." };
  if (message.code !== request.code) {
    return { ok: false, status: 400, error: "Invite code doesn't match the signed message." };
  }
  if (!isFresh(message.issuedAt, now)) {
    return { ok: false, status: 401, error: "Redeem message is stale." };
  }
  if (!(await verifyDeviceSignature(request.devicePublicKey, request.message, request.signature))) {
    return { ok: false, status: 401, error: "Device signature is invalid." };
  }
  const deviceId = await deviceKeyThumbprint(request.devicePublicKey);

  return db.transaction(async (tx): Promise<RedeemOutcome> => {
    const already = await tx.query("SELECT 1 FROM invite_redemptions WHERE device_id = $1", [deviceId]);
    if (already.rows.length > 0) {
      const known = await seatsForCode(tx, request.code, pointsPhase, false);
      return { ok: true, result: "ok", kind: known?.kind };
    }

    const found = await seatsForCode(tx, request.code, pointsPhase, true);
    if (!found) return { ok: true, result: "unknown" };
    if (found.seatsLeft === 0) return { ok: true, result: "full", kind: found.kind };

    const { kty, crv, x, y } = request.devicePublicKey;
    await tx.query("INSERT INTO devices (id, public_key_jwk) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING", [
      deviceId,
      JSON.stringify({ kty, crv, x, y }),
    ]);
    await tx.query(
      "INSERT INTO invite_redemptions (device_id, code, redeemed_at) VALUES ($1, $2, $3) ON CONFLICT (device_id) DO NOTHING",
      [deviceId, request.code, now],
    );
    return { ok: true, result: "ok", kind: found.kind };
  });
}

async function seatsForCode(
  db: Queryable,
  code: string,
  pointsPhase: 1 | 2,
  lock: boolean,
): Promise<{ kind: InviteCodeKind; seatsLeft: number | null } | null> {
  if (lock) await db.query("SELECT 1 FROM wallets WHERE invite_code = $1 FOR NO KEY UPDATE", [code]);
  const member = await db.query<{ n: string }>(
    `SELECT ${MEMBER_SEAT_BALANCE_SQL}::text AS n FROM wallets w WHERE w.invite_code = $1`,
    [code],
  );
  if (member.rows[0]) return { kind: "member", seatsLeft: memberSeatsLeft(Number(member.rows[0].n), pointsPhase) };

  const drop = await db.query<{ seats: number | null }>(
    `SELECT seats FROM drop_codes WHERE code = $1 ${lock ? "FOR UPDATE" : ""}`,
    [code],
  );
  if (!drop.rows[0]) return null;
  const seats = drop.rows[0].seats;
  // An ended code, closed in either phase.
  if (seats === 0) return { kind: "drop", seatsLeft: 0 };
  if (pointsPhase !== 1 || seats === null) return { kind: "drop", seatsLeft: null };
  const used = await queryNumber(db, "SELECT count(*)::text AS n FROM invite_redemptions WHERE code = $1", [code], "n");
  return { kind: "drop", seatsLeft: Math.max(0, seats - used) };
}
