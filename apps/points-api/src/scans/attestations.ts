import {
  addressFromOwner,
  buildAttestMessage,
  verifyPointsProof,
} from "@gleam/core/src/points/index.ts";
import {
  attestationId,
  checkAnswers,
  isScanAreaId,
  parseAttestation,
  roundReward,
  scanArea,
  scanRewardOf,
  type ChallengeFunction,
  type ParsedAttestation,
  type ScanAreaId,
  type ScanIssue,
} from "@gleam/core/src/scan/index.ts";
import { z } from "zod";
import { queryNumber, type Db, type Queryable } from "../db";
import { type GithubClient, type ReleaseFunction } from "./github";
import { owner, walletSigned } from "../request-fields";
import { areaSummaries, areasLeft, walletAreas, type AreaSummary } from "./areas";
import {
  withGithub,
  NO_RELEASE,
  failure,
  failureFromIssues,
  type ScanErrorCode,
  type ScanFailure,
  type ServerIssue,
} from "./errors";
import { paidPlaces } from "./places";
import { AttestationListCache, type UnpaidReason } from "./attestation-listing";
import { LIVENESS_WINDOW_MS } from "../points/snapshot";

const attestation = z.unknown().refine((value) => value !== undefined);

export const checkRequest = z.object({
  attestation,
  address: owner.optional(),
});
export type CheckRequest = z.infer<typeof checkRequest>;

export const submitRequest = walletSigned.extend({ attestation });
export type SubmitRequest = z.infer<typeof submitRequest>;

export interface CheckResult {
  attestationId: string;
  message: string;
  paidPlacesLeft: number;
  paidScans: number;
  area: ScanAreaId;
}

export interface SubmitResult {
  attestationId: string;
  points: string;
  paid: boolean;
  unpaidReason: UnpaidReason | null;
  paidPlacesLeft: number;
  paidScans: number;
  area: ScanAreaId | null;
  round: number | null;
}

interface ChallengeRow {
  release: string;
  commit: string;
  functions: ChallengeFunction[];
  expires_at: Date;
  used_by_attestation: string | null;
  area: string | null;
}

interface Checked {
  ok: true;
  functions: readonly ReleaseFunction[];
  area: ScanAreaId;
}

async function checkAgainstRelease(
  db: Queryable,
  github: GithubClient,
  attestation: ParsedAttestation,
  now: Date,
): Promise<Checked | ScanFailure> {
  const latest = await github.latestRelease();
  if (!latest) return NO_RELEASE;

  const issues: ServerIssue[] = [];
  const add = (code: ScanErrorCode, path: string, message: string) => issues.push({ code, path, message });
  const restart = "run `pnpm scan start` for a new one";
  if (attestation.release !== latest.release) {
    add(
      "release_not_latest",
      "release",
      `v${attestation.release} isn't the latest release (v${latest.release} is); check out v${latest.release} and run \`pnpm scan start\`.`,
    );
  } else if (attestation.commit !== latest.commit) {
    add(
      "commit_mismatch",
      "commit",
      `commit ${attestation.commit} isn't the commit of tag v${latest.release} (${latest.commit}); check out the tag and run \`pnpm scan start\` again.`,
    );
  }

  const { rows } = await db.query<ChallengeRow>(
    "SELECT release, commit, functions, expires_at, used_by_attestation, area FROM challenges WHERE id = $1",
    [attestation.challenge],
  );
  const challenge = rows[0];
  if (!challenge) {
    add("challenge_unknown", "challenge", `This challenge id is unknown; ${restart}.`);
  } else {
    if (challenge.expires_at.getTime() <= now.getTime()) add("challenge_expired", "challenge", `This challenge expired; ${restart}.`);
    else if (!isScanAreaId(challenge.area)) add("challenge_expired", "challenge", `This challenge was issued before scan areas; ${restart}.`);
    if (challenge.used_by_attestation !== null) add("challenge_used", "challenge", `This challenge was already used; ${restart}.`);
    if (challenge.release !== attestation.release) {
      add("challenge_wrong_release", "challenge", `This challenge was issued for v${challenge.release}, not v${attestation.release}; ${restart}.`);
    } else if (challenge.commit !== latest.commit) {
      add(
        "challenge_wrong_commit",
        "challenge",
        `This challenge was issued for commit ${challenge.commit}, but tag v${latest.release} now points at ${latest.commit}; run \`pnpm scan start\` again.`,
      );
    }
  }

  if (issues.length > 0 || !challenge || !isScanAreaId(challenge.area)) return failureFromIssues(issues);

  const { files, functions } = await github.filesAt(latest.commit);
  const answerIssues = checkAnswers(attestation.answers, challenge.functions, files);
  if (answerIssues.length > 0) {
    return { ok: false, status: 422, code: "answers_failed", error: answerIssues[0]!.message, issues: answerIssues };
  }
  return { ok: true, functions, area: challenge.area };
}

function invalidAttestation(issues: ScanIssue[]): ScanFailure {
  return { ok: false, status: 400, code: "invalid_attestation", error: issues[0]!.message, issues };
}

export async function checkAttestation(
  db: Queryable,
  github: GithubClient,
  request: CheckRequest,
  now: Date,
): Promise<{ ok: true; result: CheckResult } | ScanFailure> {
  const parsed = parseAttestation(request.attestation);
  if (!parsed.ok) return invalidAttestation(parsed.issues);
  return withGithub(async () => {
    const checked = await checkAgainstRelease(db, github, parsed.attestation, now);
    if (!checked.ok) return checked;
    if (request.address !== undefined) {
      const refused = await refuseScannedArea(db, request.address, parsed.attestation.release, checked);
      if (refused) return refused;
    }
    const id = await attestationId(parsed.attestation);
    const places = await paidPlaces(db, github, parsed.attestation.release);
    return {
      ok: true,
      result: {
        attestationId: id,
        message: buildAttestMessage(parsed.attestation.release, id),
        paidPlacesLeft: places.left,
        paidScans: places.taken,
        area: checked.area,
      },
    };
  });
}

// Runs in one transaction under a per-release lock. Two scans cannot claim the same paid place or round.
export async function submitAttestation(
  db: Db,
  github: GithubClient,
  request: SubmitRequest,
  now: Date,
  listings: AttestationListCache,
): Promise<{ ok: true; result: SubmitResult } | ScanFailure> {
  const parsed = parseAttestation(request.attestation);
  if (!parsed.ok) return invalidAttestation(parsed.issues);
  const attestation = parsed.attestation;
  const id = await attestationId(attestation);

  const expected = buildAttestMessage(attestation.release, id);
  if (request.message !== expected) {
    return failure(
      400,
      "message_mismatch",
      "message",
      "The signed message isn't for this attestation; sign again from the link `pnpm scan finish` printed.",
    );
  }
  if (!(await verifyPointsProof(request.proof, request.owner, request.message, request.signature))) {
    return failure(401, "invalid_signature", "signature", "The wallet signature is invalid; sign again with the wallet that owns these points.");
  }
  const address = await addressFromOwner(request.owner);

  const wallet = await db.query<{ live: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM wallet_devices wd JOIN devices d ON d.id = wd.device_id
                    WHERE wd.address = w.address AND d.last_heartbeat_at >= $2) AS live
       FROM wallets w WHERE w.address = $1`,
    [address, new Date(now.getTime() - LIVENESS_WINDOW_MS)],
  );
  if (!wallet.rows[0]) return notRegistered();
  if (!wallet.rows[0].live) {
    return failure(
      403,
      "wallet_not_live",
      "owner",
      "This wallet's extension hasn't checked in during the last 3 days; open Gleam so it can, then sign again.",
    );
  }

  const earlier = await db.query<{ paid: boolean; unpaid_reason: UnpaidReason | null; points: string; area: string | null; round: number | null }>(
    `SELECT a.paid, a.unpaid_reason, a.area, a.round,
            coalesce((SELECT sum(amount_atomic) FROM scan_points WHERE attestation_id = a.id AND kind = 'scan'), 0)::text AS points
       FROM attestations a WHERE a.id = $1 AND a.address = $2`,
    [id, address],
  );
  if (earlier.rows[0]) {
    const { paid, points, unpaid_reason: unpaidReason, area, round } = earlier.rows[0];
    const places = await paidPlaces(db, github, attestation.release);
    return {
      ok: true,
      result: {
        attestationId: id,
        points,
        paid,
        unpaidReason,
        paidPlacesLeft: places.left,
        paidScans: places.taken,
        area: isScanAreaId(area) ? area : null,
        round,
      },
    };
  }

  const checked = await withGithub(() => checkAgainstRelease(db, github, attestation, now));
  if (!checked.ok) return checked;

  const outcome = await db.transaction(async (tx): Promise<{ ok: true; result: SubmitResult } | ScanFailure> => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`attest:${attestation.release}`]);
    const held = await tx.query("SELECT 1 FROM wallets WHERE address = $1 FOR SHARE", [address]);
    if (held.rows.length === 0) return notRegistered();

    const challenge = await tx.query<{ used_by_attestation: string | null }>(
      "SELECT used_by_attestation FROM challenges WHERE id = $1 FOR UPDATE",
      [attestation.challenge],
    );
    if (challenge.rows[0]?.used_by_attestation) {
      return failure(409, "challenge_used", "challenge", "This challenge was already used; run `pnpm scan start` for a new one.");
    }

    const refused = await refuseScannedArea(tx, address, attestation.release, checked);
    if (refused) return refused;

    const round = (await walletRoundsDone(tx, address, attestation.release)) + 1;
    const { left, taken } = await paidPlaces(tx, github, attestation.release);
    const points = left > 0 ? roundReward(await scanReward(tx, now), round) : 0n;
    const paid = points > 0n;
    const unpaidReason: UnpaidReason | null = paid ? null : left > 0 ? "no_snapshot" : "places_taken";

    await tx.query(
      `INSERT INTO attestations (id, release, commit, challenge_id, address, owner, signature, proof, message, body, paid, created_at, function_total, unpaid_reason, area, round)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        id, attestation.release, attestation.commit, attestation.challenge, address, request.owner, request.signature, request.proof,
        request.message, JSON.stringify(attestation), paid, now, checked.functions.length, unpaidReason, checked.area, round,
      ],
    );
    await tx.query("UPDATE challenges SET used_by_attestation = $2 WHERE id = $1", [attestation.challenge, id]);
    const answered = attestation.answers.flatMap(({ file, symbol }) =>
      checked.functions.filter((fn) => fn.file === file && fn.symbol === symbol),
    );
    await tx.query(
      `INSERT INTO examined_functions (attestation_id, file, symbol, fingerprint)
       SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[]) ON CONFLICT DO NOTHING`,
      [id, answered.map((fn) => fn.file), answered.map((fn) => fn.symbol), answered.map((fn) => fn.fingerprint)],
    );
    if (points > 0n) {
      await tx.query(
        "INSERT INTO scan_points (address, attestation_id, kind, amount_atomic, created_at) VALUES ($1, $2, 'scan', $3, $4)",
        [address, id, points.toString(), now],
      );
    }
    return {
      ok: true,
      result: {
        attestationId: id,
        points: points.toString(),
        paid,
        unpaidReason,
        paidPlacesLeft: paid ? left - 1 : left,
        paidScans: paid ? taken + 1 : taken,
        area: checked.area,
        round,
      },
    };
  });
  if (outcome.ok) listings.clear();
  return outcome;
}

export async function walletRoundsDone(db: Queryable, address: string, release: string): Promise<number> {
  return queryNumber(
    db,
    "SELECT count(*)::text AS n FROM attestations WHERE address = $1 AND release = $2 AND voided_at IS NULL",
    [address, release],
    "n",
  );
}

async function refuseScannedArea(db: Queryable, address: string, release: string, checked: Checked): Promise<ScanFailure | null> {
  const scanned = await walletAreas(db, address, release);
  if (!scanned.has(checked.area)) return null;
  const next = areasLeft(await areaSummaries(db, release, checked.functions), scanned)[0];
  return alreadyAttested(release, checked.area, next);
}

function alreadyAttested(release: string, area: ScanAreaId, next: AreaSummary | undefined): ScanFailure {
  const message = next
    ? `This wallet already scanned the ${scanArea(area).label} area of v${release}; run \`pnpm scan start --area ${next.id}\` to scan ${next.label} instead.`
    : `This wallet has scanned every area of v${release}; wait for the next release.`;
  return failure(409, "already_attested", "owner", message);
}

function notRegistered(): ScanFailure {
  return failure(
    403,
    "wallet_not_registered",
    "owner",
    "This wallet isn't registered for Gleam Points; register it in Gleam → Points, then sign again.",
  );
}

export interface ScanRewardBasis {
  day: string | null;
  issuedAtomic: bigint;
  rewardAtomic: bigint;
}

export async function scanRewardBasis(db: Queryable, now: Date): Promise<ScanRewardBasis> {
  const { rows } = await db.query<{ day: string | null; total: string }>(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day, coalesce(sum(p.holding_atomic), 0)::text AS total
       FROM (SELECT max(day) AS day FROM snapshot_runs WHERE day < $1::date) d
       LEFT JOIN points p ON p.day = d.day
      GROUP BY d.day`,
    [now.toISOString().slice(0, 10)],
  );
  const issuedAtomic = BigInt(rows[0]!.total);
  return { day: rows[0]!.day, issuedAtomic, rewardAtomic: scanRewardOf(issuedAtomic) };
}

export async function scanReward(tx: Queryable, now: Date): Promise<bigint> {
  return (await scanRewardBasis(tx, now)).rewardAtomic;
}
