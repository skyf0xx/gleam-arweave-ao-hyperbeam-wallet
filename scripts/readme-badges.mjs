// @ts-check
// Badges are committed SVGs. A shields URL goes through GitHub's image proxy. The proxy shows broken images while shields is slow on an uncached URL.
import console from "node:console";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SCORECARD_API = "https://api.securityscorecards.dev/projects/github.com/skyf0xx/gleam-arweave-ao-hyperbeam-wallet";
export const RELEASE_BADGE = "docs/badges/release.svg";
export const SCORECARD_BADGE = "docs/badges/scorecard.svg";
const MAX_BADGE_BYTES = 16 * 1024;

/** @param {number} score */
function scoreColor(score) {
  if (score >= 8) return "brightgreen";
  if (score >= 5) return "yellow";
  if (score >= 2) return "orange";
  return "red";
}

/** @param {string} version e.g. "1.55.0" */
export function releaseBadgeUrl(version) {
  return `https://img.shields.io/badge/release-v${version}-blue`;
}

/** @param {number} score */
export function scorecardBadgeUrl(score) {
  return `https://img.shields.io/badge/openssf_scorecard-${score.toFixed(1)}-${scoreColor(score)}`;
}

/**
 * @param {string} url @param {typeof fetch} fetchImpl
 */
export async function fetchBadge(url, fetchImpl) {
  const res = await fetchImpl(url, { signal: globalThis.AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const svg = await res.text();
  if (svg.length > MAX_BADGE_BYTES || !/^<svg[\s>]/.test(svg) || !svg.trimEnd().endsWith("</svg>") || /<script|<foreignObject/i.test(svg)) {
    throw new Error(`${url}: not a badge SVG`);
  }
  return svg;
}

/**
 * @param {typeof fetch} fetchImpl
 */
export async function fetchScorecardScore(fetchImpl = globalThis.fetch) {
  try {
    const res = await fetchImpl(SCORECARD_API, { signal: globalThis.AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const body = /** @type {unknown} */ (await res.json());
    const score = body && typeof body === "object" && "score" in body ? body.score : undefined;
    return typeof score === "number" && score >= 0 && score <= 10 ? score : null;
  } catch {
    return null;
  }
}

/**
 * @param {string} root @param {string} version @param {number | null} score
 * @param {typeof fetch} [fetchImpl]
 */
export async function writeReadmeBadges(root, version, score, fetchImpl = globalThis.fetch) {
  /** @type {[string, string][]} */
  const badges = [[RELEASE_BADGE, await fetchBadge(releaseBadgeUrl(version), fetchImpl)]];
  if (score !== null) {
    try {
      badges.push([SCORECARD_BADGE, await fetchBadge(scorecardBadgeUrl(score), fetchImpl)]);
    } catch (error) {
      console.warn(`Kept the last Scorecard badge: ${/** @type {Error} */ (error).message}`);
    }
  }
  return badges.flatMap(([file, svg]) => {
    const path = join(root, file);
    let before = null;
    try {
      before = readFileSync(path, "utf8");
    } catch {
      // The badge file does not exist yet.
    }
    if (before === svg) return [];
    writeFileSync(path, svg);
    return [file];
  });
}
