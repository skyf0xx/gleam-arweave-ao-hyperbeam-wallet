import { parseArgs } from "node:util";
import { isValidInviteCode, normalizeInviteCode } from "@gleam/core/src/points/index.ts";
import type { Db } from "../db";
import { randomCodeSuffix } from "./invite-code";

export const DEFAULT_DROP_PREFIX = "GLEAM";
export const DROP_SUFFIX_LENGTH = 8;
const MAX_PREFIX_LENGTH = 16 - DROP_SUFFIX_LENGTH;
const MAX_ATTEMPTS = 5;
const ATOMIC_PER_POINT = 10n ** 12n;
export const DEFAULT_SITE_URL = "https://gleamwallet.app/";

export interface DropCodeOptions {
  label: string;
  seats: number | null;
  /** Given to the first wallet an install joins Points with. */
  points: number | null;
  prefix: string;
  until: Date | null;
}

export interface DropCode {
  code: string;
  seats: number | null;
  points: number | null;
  label: string;
}

export function parseDropCodeArgs(argv: string[]): DropCodeOptions {
  const { values } = parseArgs({
    args: argv,
    options: {
      label: { type: "string" },
      seats: { type: "string" },
      unlimited: { type: "boolean" },
      points: { type: "string" },
      prefix: { type: "string" },
      until: { type: "string" },
    },
    strict: true,
  });

  const label = values.label?.trim();
  if (!label) throw new Error("--label is required.");

  if (Boolean(values.unlimited) === (values.seats !== undefined)) {
    throw new Error("Pass exactly one of --seats <n> or --unlimited.");
  }
  const seats = positiveInteger("--seats", values.seats);
  const points = positiveInteger("--points", values.points);

  const prefix = (values.prefix ?? DEFAULT_DROP_PREFIX).toUpperCase();
  if (!new RegExp(`^[A-Z]{1,${MAX_PREFIX_LENGTH}}$`).test(prefix)) {
    throw new Error(`--prefix must be 1 to ${MAX_PREFIX_LENGTH} letters A-Z.`);
  }

  let until: Date | null = null;
  if (values.until !== undefined) {
    until = new Date(values.until);
    if (Number.isNaN(until.getTime())) throw new Error("--until must be a date, e.g. 2026-10-20T18:00:00Z.");
  }
  return { label, seats, points, prefix, until };
}

function positiveInteger(flag: string, raw: string | undefined): number | null {
  if (raw === undefined) return null;
  if (!/^[1-9]\d{0,8}$/.test(raw)) throw new Error(`${flag} must be a positive integer.`);
  return Number(raw);
}

export async function createDropCode(
  db: Db,
  options: DropCodeOptions,
  randomSuffix: (length: number) => string = randomCodeSuffix,
): Promise<DropCode> {
  return db.transaction(async (tx) => {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const code = options.prefix + randomSuffix(DROP_SUFFIX_LENGTH);
      if (!isValidInviteCode(code)) throw new Error(`Generated code "${code}" isn't a valid invite code.`);
      const taken = await tx.query(
        "SELECT 1 FROM wallets WHERE invite_code = $1 UNION ALL SELECT 1 FROM drop_codes WHERE code = $1",
        [code],
      );
      if (taken.rows.length > 0) continue;
      await tx.query("INSERT INTO drop_codes (code, seats, label, points_atomic) VALUES ($1, $2, $3, $4)", [
        code,
        options.seats,
        options.label,
        options.points === null ? null : (BigInt(options.points) * ATOMIC_PER_POINT).toString(),
      ]);
      return { code, seats: options.seats, points: options.points, label: options.label };
    }
    throw new Error("Couldn't find an unused code. Try again.");
  });
}

/** Closes a code for good: it admits no more installs and pays no more points. Points already paid stay. */
export async function endDropCode(db: Db, rawCode: string): Promise<string> {
  const code = normalizeInviteCode(rawCode);
  const { rows } = await db.query<{ label: string }>("UPDATE drop_codes SET seats = 0 WHERE code = $1 RETURNING label", [code]);
  if (!rows[0]) throw new Error(`No drop code "${code}".`);
  return `${code}  ended  ${rows[0].label}`;
}

export function dropLink(code: string, until: Date | null, siteUrl: string = DEFAULT_SITE_URL): string {
  const url = new URL("invite.html", siteUrl);
  url.searchParams.set("c", code);
  if (until) url.searchParams.set("until", until.toISOString());
  return url.toString();
}

export function formatDropCode(
  { code, seats, points, label }: DropCode,
  until: Date | null = null,
  siteUrl: string = DEFAULT_SITE_URL,
): string {
  const summary = `${code}  ${seats === null ? "unlimited seats" : `${seats} seats`}${points === null ? "" : `  ${points} points`}  ${label}`;
  return `${summary}\n${dropLink(code, until, siteUrl)}`;
}
