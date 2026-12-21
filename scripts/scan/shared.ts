import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { isScanAreaId, RELEASE_PATTERN, type ChallengeFunction, type ScanAreaId } from "../../packages/core/src/scan/index.ts";
import { ATOMIC, scanAreaIdSchema } from "../../packages/core/src/scan/schemas.ts";

export const SCAN_DIR = ".gleam-scan";
export const ROUNDS_DIR = `${SCAN_DIR}/rounds`;
export const CURRENT_FILE = `${SCAN_DIR}/current`;

export const DECLINES_FILE = `${SCAN_DIR}/declines`;

export const CLOSING_HEADER = "Show the user exactly this, as the last thing you write:";

export function roundPaths(area: ScanAreaId) {
  const dir = `${ROUNDS_DIR}/${area}`;
  return {
    dir,
    challenge: `${dir}/challenge.json`,
    attestation: `${dir}/attestation.json`,
    areaFiles: `${dir}/area-files.txt`,
    startedAt: `${dir}/started-at`,
    finished: `${dir}/finished.json`,
    signed: `${dir}/signed.json`,
    filed: `${dir}/filed.txt`,
  };
}

export type GitRunner = (args: string[]) => Promise<string>;

export interface Deps {
  fetchImpl: typeof fetch;
  git: GitRunner;
  root: string;
  now: () => number;
  apiUrl: string;
  siteUrl: string;
}

export interface Problem {
  path: string;
  message: string;
  code?: string;
}

export interface ChallengeResponse {
  challenge: string;
  release: string;
  commit: string;
  area: ScanAreaId;
  functions: ChallengeFunction[];
  expiresAt: string;
}

export interface Outcome {
  ok: boolean;
  command: "start" | "finish" | "file" | "next";
  lines: string[];
  issues: Problem[];
  json: Record<string, unknown>;
}

export function fail(command: Outcome["command"], issues: Problem[], lines: string[] = [], json: Record<string, unknown> = {}): Outcome {
  return { ok: false, command, lines, issues, json };
}

export { ATOMIC };

export function guardOf<T>(schema: z.ZodType): (value: unknown) => value is T {
  return (value): value is T => schema.safeParse(value).success;
}

export function shapeProblem(path: string, what: string, rerun: string): Problem {
  return {
    path,
    message: `The points API sent ${what} in an unexpected shape; update this checkout (\`git fetch --tags\`) and run \`${rerun}\` again.`,
  };
}

export function parseJsonOrUndefined(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function closingLines(message: string[]): string[] {
  return ["", CLOSING_HEADER, "", ...message];
}

export function closingJson(message: string[]): { closingHeader: string; userMessage: string } {
  return { closingHeader: CLOSING_HEADER, userMessage: message.join("\n") };
}

export async function readText(deps: Deps, file: string): Promise<string | undefined> {
  try {
    return await readFile(join(deps.root, file), "utf8");
  } catch {
    return undefined;
  }
}

export async function writeText(deps: Deps, file: string, text: string): Promise<void> {
  await mkdir(join(deps.root, dirname(file)), { recursive: true });
  await writeFile(join(deps.root, file), text);
}

export async function writeJson(deps: Deps, file: string, value: unknown): Promise<void> {
  await writeText(deps, file, `${JSON.stringify(value, null, 2)}\n`);
}

export async function readJson(deps: Deps, file: string): Promise<unknown> {
  const text = await readText(deps, file);
  return text === undefined ? undefined : parseJsonOrUndefined(text);
}

export async function readDeclines(deps: Deps): Promise<number> {
  const n = Number((await readText(deps, DECLINES_FILE))?.trim());
  return Number.isInteger(n) && n > 0 ? n : 0;
}

export const declinesLine = (n: number) => `Unanswered sign requests so far: ${n} (${DECLINES_FILE}).`;

export async function readCurrent(deps: Deps): Promise<ScanAreaId | undefined> {
  const text = (await readText(deps, CURRENT_FILE))?.trim();
  return isScanAreaId(text) ? text : undefined;
}

export async function gitOrUndefined(deps: Deps, args: string[]): Promise<string | undefined> {
  try {
    return (await deps.git(args)).trim();
  } catch {
    return undefined;
  }
}

export async function showAtCommit(deps: Deps, commit: string, file: string): Promise<string | undefined> {
  try {
    return await deps.git(["show", `${commit}:${file}`]);
  } catch {
    return undefined;
  }
}

/** A release as the server names it: x.y.z. It becomes part of a folder name and of messages to the agent. */
export const releaseSchema = z.string().regex(RELEASE_PATTERN);

export const isChallengeResponse = guardOf<ChallengeResponse>(
  z.object({
    challenge: z.string(),
    release: releaseSchema,
    commit: z.string(),
    expiresAt: z.string(),
    area: scanAreaIdSchema,
    functions: z.array(z.object({ file: z.string(), symbol: z.string() })),
  }),
);

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function jsonParseProblem(file: string, text: string, error: unknown): Problem {
  const detail = errorMessage(error);
  const position = /position (\d+)/.exec(detail);
  let where = "";
  if (position) {
    const before = text.slice(0, Number(position[1]));
    const line = before.split("\n").length;
    where = ` at line ${line}, column ${before.length - before.lastIndexOf("\n")}`;
  }
  return { path: file, message: `${file} isn't valid JSON${where}; fix the syntax (${detail.split("\n")[0]}).` };
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (h > 0) return `${h}h ${pad(m)}m ${pad(sec)}s`;
  if (m > 0) return `${m}m ${pad(sec)}s`;
  return `${sec}s`;
}

export const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`;
