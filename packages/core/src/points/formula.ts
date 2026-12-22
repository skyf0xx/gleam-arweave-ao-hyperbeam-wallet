/**
 * The daily points formula (POINTS.md § Rules). Points use the same 12
 * decimals as AR and AO, so a balance in atomic units is already its
 * daily holding points. No conversion is needed.
 */

import { curve } from "./curve";

export interface WalletSnapshot {
  address: string;
  deviceId: string;
  arAtomic: string;
  aoAtomic: string;
  live: boolean;
  referredBy: string | null;
  originalFounder: boolean;
}

export interface DailyPoints {
  holdingAtomic: string;
  refereeBonusAtomic: string;
  founderBonusAtomic: string;
  referrerBonusAtomic: string;
  totalAtomic: string;
}

const BONUS_DIVISOR = 10n;

export function rawBalance(arAtomic: string, aoAtomic: string): bigint {
  return parseAtomic(arAtomic) + parseAtomic(aoAtomic);
}

/**
 * A wallet's holding points. The curve applies once to the whole
 * install's combined balance, then splits by each wallet's share of it.
 */
export function sharedBase(ownRaw: bigint, deviceRaw: bigint): bigint {
  if (deviceRaw === 0n) return 0n;
  return (curve(deviceRaw) * ownRaw) / deviceRaw;
}

/**
 * Points every wallet in one day's snapshot earns, keyed by address.
 *
 * Bonuses are always 10% of the referee's base, rounded down. Referral
 * points never earn more referral points. A referrer that isn't live,
 * or isn't in the snapshot, earns nothing that day. The referee's own
 * bonus doesn't depend on the referrer being live. An original founder
 * with no referrer still gets the 10% bonus, with nobody paying for it.
 * One with a referrer gets it once, as a referee.
 */
export function computeDailyPoints(snapshots: readonly WalletSnapshot[]): Map<string, DailyPoints> {
  const byAddress = new Map<string, WalletSnapshot>();
  for (const snapshot of snapshots) {
    if (byAddress.has(snapshot.address)) {
      throw new Error(`Wallet ${snapshot.address} appears twice in one snapshot.`);
    }
    byAddress.set(snapshot.address, snapshot);
  }

  const raw = new Map<string, bigint>();
  const deviceRaw = new Map<string, bigint>();
  for (const snapshot of snapshots) {
    const own = snapshot.live ? rawBalance(snapshot.arAtomic, snapshot.aoAtomic) : 0n;
    raw.set(snapshot.address, own);
    deviceRaw.set(snapshot.deviceId, (deviceRaw.get(snapshot.deviceId) ?? 0n) + own);
  }
  const base = new Map<string, bigint>();
  for (const snapshot of snapshots) {
    base.set(snapshot.address, sharedBase(raw.get(snapshot.address)!, deviceRaw.get(snapshot.deviceId)!));
  }

  const referrerBonus = new Map<string, bigint>();
  const refereeBonus = new Map<string, bigint>();
  const founderBonus = new Map<string, bigint>();
  for (const snapshot of snapshots) {
    const referrer = snapshot.referredBy;
    if (referrer === null || referrer === snapshot.address) {
      if (snapshot.originalFounder) founderBonus.set(snapshot.address, base.get(snapshot.address)! / BONUS_DIVISOR);
      continue;
    }
    const bonus = base.get(snapshot.address)! / BONUS_DIVISOR;
    refereeBonus.set(snapshot.address, bonus);
    if (byAddress.get(referrer)?.live) {
      referrerBonus.set(referrer, (referrerBonus.get(referrer) ?? 0n) + bonus);
    }
  }

  const result = new Map<string, DailyPoints>();
  for (const snapshot of snapshots) {
    const holding = base.get(snapshot.address)!;
    const asReferee = refereeBonus.get(snapshot.address) ?? 0n;
    const asFounder = founderBonus.get(snapshot.address) ?? 0n;
    const asReferrer = referrerBonus.get(snapshot.address) ?? 0n;
    result.set(snapshot.address, {
      holdingAtomic: holding.toString(),
      refereeBonusAtomic: asReferee.toString(),
      founderBonusAtomic: asFounder.toString(),
      referrerBonusAtomic: asReferrer.toString(),
      totalAtomic: (holding + asReferee + asFounder + asReferrer).toString(),
    });
  }
  return result;
}

const MS_PER_DAY = 86_400_000n;

export interface PointsEstimateInput {
  settledAtomic: string;
  settledAtMs: number;
  dailyRateAtomic: string;
  nowMs: number;
}

/**
 * Projects the points total between snapshots, so the header chip can
 * tick up live. Capped at one day past the last snapshot: past that
 * point the next snapshot is overdue, and showing more would overstate
 * points the server may never credit.
 */
export function estimatePoints(input: PointsEstimateInput): string {
  const elapsed = BigInt(Math.min(Math.max(input.nowMs - input.settledAtMs, 0), Number(MS_PER_DAY)));
  const settled = parseAtomic(input.settledAtomic);
  const accrued = (parseAtomic(input.dailyRateAtomic) * elapsed) / MS_PER_DAY;
  return (settled + accrued).toString();
}

/**
 * Daily rate from a wallet's own balance, its install's combined
 * balance, and whether it was referred. This doesn't include the
 * referrer's share, since that depends on other wallets' balances.
 * Callers add the server-reported referrer bonus on top.
 */
export function ownDailyRate(
  ownAtomic: string,
  deviceAtomic: string,
  referred: boolean,
  originalFounder = false,
): string {
  const base = sharedBase(parseAtomic(ownAtomic), parseAtomic(deviceAtomic));
  return (referred || originalFounder ? base + base / BONUS_DIVISOR : base).toString();
}

function parseAtomic(value: string): bigint {
  if (!/^\d+$/.test(value)) {
    throw new Error(`Expected an atomic integer string, got "${value}".`);
  }
  return BigInt(value);
}
