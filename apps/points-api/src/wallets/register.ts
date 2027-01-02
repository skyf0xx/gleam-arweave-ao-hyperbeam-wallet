import {
  addressFromOwner,
  deviceKeyThumbprint,
  parseRegisterMessage,
  verifyPointsProof,
} from "@gleam/core/src/points/index.ts";
import type { z } from "zod";
import type { Db, Queryable } from "../db";
import { devicePublicKey, isFresh, walletSigned } from "../request-fields";

export const registerRequest = walletSigned.extend({ devicePublicKey });
export type RegisterRequest = z.infer<typeof registerRequest>;

export interface RegisterResult {
  address: string;
  inviteCode: string;
  referred: boolean;
}

export type RegisterOutcome =
  | { ok: true; result: RegisterResult }
  | { ok: false; status: 400 | 401 | 409; error: string }
  | { ok: false; status: 403; error: string; code: "invite_required" };

const INVITE_REQUIRED = { ok: false, status: 403, error: "Invite required.", code: "invite_required" } as const;

const MAX_INVITE_CODE_ATTEMPTS = 5;


// Phase 1: a new wallet needs an install that redeemed an invite or already has a registered wallet. Founding numbers come from a sequence and are never reused.
export async function register(
  db: Db,
  request: RegisterRequest,
  now: Date,
  newInviteCode: () => string,
  pointsPhase: 1 | 2,
): Promise<RegisterOutcome> {
  const message = parseRegisterMessage(request.message);
  if (!message) return { ok: false, status: 400, error: "Malformed register message." };
  if (!isFresh(message.issuedAt, now)) {
    return { ok: false, status: 401, error: "Register message is stale." };
  }
  if ((await deviceKeyThumbprint(request.devicePublicKey)) !== message.deviceKeyThumbprint) {
    return { ok: false, status: 400, error: "Device key doesn't match the signed thumbprint." };
  }

  if (!(await verifyPointsProof(request.proof, request.owner, request.message, request.signature))) return { ok: false, status: 401, error: "Wallet signature is invalid." };

  const address = await addressFromOwner(request.owner);
  const deviceId = message.deviceKeyThumbprint;
  const { kty, crv, x, y } = request.devicePublicKey;

  return db.transaction(async (tx): Promise<RegisterOutcome> => {
    // Leave deletes devices under this same lock.
    // The invite check below must not pass for a device that is about to be deleted.
    await tx.query("SELECT 1 FROM devices WHERE id = $1 FOR UPDATE", [deviceId]);
    const existing = await tx.query<{ invite_code: string; referred_by: string | null }>(
      "SELECT invite_code, referred_by FROM wallets WHERE address = $1 FOR UPDATE",
      [address],
    );
    if (!existing.rows[0] && pointsPhase === 1 && !(await installMayAddWallet(tx, deviceId))) return INVITE_REQUIRED;

    await tx.query(
      `INSERT INTO devices (id, public_key_jwk, last_heartbeat_at) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET last_heartbeat_at = EXCLUDED.last_heartbeat_at`,
      [deviceId, JSON.stringify({ kty, crv, x, y }), now],
    );

    if (existing.rows[0]) {
      await tx.query("UPDATE wallets SET device_id = $1 WHERE address = $2", [deviceId, address]);
      await addInstall(tx, address, deviceId);
      const { invite_code, referred_by } = existing.rows[0];
      return { ok: true, result: { address, inviteCode: invite_code, referred: referred_by !== null } };
    }

    const referredBy = message.inviteCode ? await referrerFor(tx, deviceId, message.inviteCode, address) : null;
    const inviteCode = await insertWallet(tx, { address, deviceId, referredBy, now, pointsPhase }, newInviteCode);
    if (inviteCode === null) {
      return { ok: false, status: 409, error: "This wallet is being registered elsewhere. Try again." };
    }
    await creditDropCode(tx, address, deviceId, now);
    await addInstall(tx, address, deviceId);
    return { ok: true, result: { address, inviteCode, referred: referredBy !== null } };
  });
}

async function addInstall(tx: Queryable, address: string, deviceId: string): Promise<void> {
  await tx.query("INSERT INTO wallet_devices (address, device_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
    address,
    deviceId,
  ]);
}

// Pays an install's first wallet, and only a wallet new to Points: one member could otherwise collect again from every new install.
async function creditDropCode(tx: Queryable, address: string, deviceId: string, now: Date): Promise<void> {
  await tx.query(
    `INSERT INTO bonus_points (address, amount_atomic, reason, created_at)
     SELECT $1, dc.points_atomic, dc.code, $3
       FROM invite_redemptions ir JOIN drop_codes dc ON dc.code = ir.code
      WHERE ir.device_id = $2 AND dc.points_atomic IS NOT NULL AND dc.seats IS DISTINCT FROM 0
        AND NOT EXISTS (SELECT 1 FROM wallet_devices WHERE device_id = $2)`,
    [address, deviceId, now],
  );
}

async function installMayAddWallet(tx: Queryable, deviceId: string): Promise<boolean> {
  const { rows } = await tx.query<{ allowed: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM invite_redemptions WHERE device_id = $1)
         OR EXISTS (SELECT 1 FROM wallet_devices WHERE device_id = $1) AS allowed`,
    [deviceId],
  );
  return rows[0]?.allowed === true;
}

async function referrerFor(tx: Queryable, deviceId: string, inviteCode: string, address: string): Promise<string | null> {
  const deviceWallets = await tx.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM wallet_devices WHERE device_id = $1",
    [deviceId],
  );
  if (deviceWallets.rows[0]?.count !== "0") return null;
  const referrer = await tx.query<{ address: string }>("SELECT address FROM wallets WHERE invite_code = $1", [
    inviteCode,
  ]);
  const referrerAddress = referrer.rows[0]?.address ?? null;
  return referrerAddress === address ? null : referrerAddress;
}

async function insertWallet(
  tx: Queryable,
  wallet: { address: string; deviceId: string; referredBy: string | null; now: Date; pointsPhase: 1 | 2 },
  newInviteCode: () => string,
): Promise<string | null> {
  for (let attempt = 0; attempt < MAX_INVITE_CODE_ATTEMPTS; attempt++) {
    const inviteCode = newInviteCode();
    const inserted = await tx.query<{ invite_code: string }>(
      `INSERT INTO wallets (address, device_id, invite_code, referred_by, registered_at, founding_number)
       SELECT $1, $2, $3, $4, $5, CASE WHEN $6::boolean THEN nextval('founding_number_seq')::integer END
        WHERE NOT EXISTS (SELECT 1 FROM drop_codes WHERE code = $3)
       ON CONFLICT DO NOTHING
       RETURNING invite_code`,
      [wallet.address, wallet.deviceId, inviteCode, wallet.referredBy, wallet.now, wallet.pointsPhase === 1],
    );
    if (inserted.rows[0]) return inserted.rows[0].invite_code;
    // A concurrent registration of the same address committed first.
    // Retrying with another invite code would conflict again.
    const taken = await tx.query("SELECT 1 FROM wallets WHERE address = $1", [wallet.address]);
    if (taken.rows.length > 0) return null;
  }
  throw new Error("Couldn't generate a unique invite code.");
}
