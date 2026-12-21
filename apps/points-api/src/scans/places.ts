import { paidPlacesFor } from "@gleam/core/src/scan/index.ts";
import { queryNumber, type Queryable } from "../db";
import type { GithubClient, ReleaseFunction } from "./github";
import { examinedFunctions } from "./areas";

export interface PaidPlaces {
  total: number;
  taken: number;
  left: number;
}

async function storedTotal(db: Queryable, release: string): Promise<number | null> {
  const { rows } = await db.query<{ paid_places: number }>("SELECT paid_places FROM scan_releases WHERE release = $1", [release]);
  return rows[0]?.paid_places ?? null;
}

// Set on first request and then kept. The total never falls as scans examine the functions it was counted from.
export async function openRelease(db: Queryable, release: string, functions: readonly ReleaseFunction[]): Promise<number> {
  const stored = await storedTotal(db, release);
  if (stored !== null) return stored;
  const examined = await examinedFunctions(db, release, functions);
  await db.query("INSERT INTO scan_releases (release, paid_places, created_at) VALUES ($1, $2, now()) ON CONFLICT (release) DO NOTHING", [
    release,
    paidPlacesFor(functions.length - examined.size, release),
  ]);
  return (await storedTotal(db, release))!;
}

// Only the latest release can be scanned, so only it opens places. Opening takes one GitHub read, then the total is kept.
export async function paidPlaces(db: Queryable, github: GithubClient, release: string): Promise<PaidPlaces> {
  let total = await storedTotal(db, release);
  if (total === null) {
    const latest = await github.latestRelease();
    total = latest?.release === release ? await openRelease(db, release, (await github.filesAt(latest.commit)).functions) : 0;
  }
  const taken = await queryNumber(
    db,
    "SELECT count(*)::text AS taken FROM attestations WHERE release = $1 AND paid AND voided_at IS NULL",
    [release],
    "taken",
  );
  return { total, taken, left: Math.max(0, total - taken) };
}
