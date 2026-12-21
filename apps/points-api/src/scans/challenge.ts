import { randomBytes } from "node:crypto";
import {
  CHALLENGE_SIZE,
  SCAN_AREAS,
  isScanAreaId,
  pickChallenge,
  scanArea,
  type ChallengeFunction,
  type ScanAreaId,
} from "@gleam/core/src/scan/index.ts";
import { z } from "zod";
import type { Queryable } from "../db";
import type { GithubClient } from "./github";
import { areaSummaries, byLeastCovered, canChallenge, functionKey, functionLooks } from "./areas";
import { NO_RELEASE, failure, withGithub, type ScanFailure } from "./errors";
import { openRelease } from "./places";

export const CHALLENGE_TTL_MS = 72 * 3_600_000;
const PURGE_AFTER_MS = 24 * 3_600_000;

export interface IssuedChallenge {
  challenge: string;
  release: string;
  commit: string;
  area: ScanAreaId;
  functions: ChallengeFunction[];
  expiresAt: string;
}

const AREA_ERROR = `area must be one of ${SCAN_AREAS.map((area) => area.id).join(", ")}.`;

export const challengeQuery = z.object({
  area: z.custom<ScanAreaId>((value) => typeof value === "string" && isScanAreaId(value), { error: AREA_ERROR }).optional(),
});

export async function issueChallenge(
  db: Queryable,
  github: GithubClient,
  now: Date,
  requested: ScanAreaId | null = null,
): Promise<{ ok: true; challenge: IssuedChallenge } | ScanFailure> {
  return withGithub(async () => {
    const latest = await github.latestRelease();
    if (!latest) return NO_RELEASE;
    const { functions } = await github.filesAt(latest.commit);
    await openRelease(db, latest.release, functions);

    let area: ScanAreaId;
    if (requested) {
      if (functions.filter((fn) => fn.area === requested).length < CHALLENGE_SIZE) {
        return failure(
          503,
          "challenge_unavailable",
          "area",
          `The ${scanArea(requested).label} area of v${latest.release} has fewer than ${CHALLENGE_SIZE} security functions to ask about; scan another area.`,
        );
      }
      area = requested;
    } else {
      const open = (await areaSummaries(db, latest.release, functions)).filter(canChallenge);
      const least = open.sort(byLeastCovered)[0];
      if (!least) {
        return failure(
          503,
          "challenge_unavailable",
          "$",
          `v${latest.release} has fewer than ${CHALLENGE_SIZE} security functions to ask about in any area; tell the maintainers, since scans can't start until it does.`,
        );
      }
      area = least.id;
    }

    const pool = functions.filter((fn) => fn.area === area);
    const looks = await functionLooks(db, latest.release, pool);
    const looksAt = (fn: { file: string; symbol: string }) => looks.get(functionKey(fn)) ?? 0;
    const fewest = Math.min(...pool.map(looksAt));
    const picked = await pickChallenge(
      pool,
      randomBytes(32),
      pool.filter((fn) => looksAt(fn) === fewest),
    );
    const id = randomBytes(24).toString("base64url");
    const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS);
    await db.query(
      "DELETE FROM challenges WHERE expires_at < $1 AND used_by_attestation IS NULL AND NOT EXISTS (SELECT 1 FROM attestations a WHERE a.challenge_id = challenges.id)",
      [new Date(now.getTime() - PURGE_AFTER_MS)],
    );
    await db.query(
      "INSERT INTO challenges (id, release, commit, functions, created_at, expires_at, area) VALUES ($1, $2, $3, $4, $5, $6, $7)",
      [id, latest.release, latest.commit, JSON.stringify(picked), now, expiresAt, area],
    );
    return {
      ok: true,
      challenge: { challenge: id, release: latest.release, commit: latest.commit, area, functions: picked, expiresAt: expiresAt.toISOString() },
    };
  });
}
