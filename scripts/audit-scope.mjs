#!/usr/bin/env node
// @ts-check
// Lists the security surface in audit order with code line counts, so an
// auditor's line budget maps to an exact set of files. The output is
// coloured.
//
//   pnpm audit:scope                  every row
//   pnpm audit:scope --budget 2000    the rows that fit, and the next one
//   pnpm audit:scope --files          each row's files as well
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative, resolve } from "node:path";
import process from "node:process";
import { styleText } from "node:util";
import { fileURLToPath } from "node:url";
import { parseSurface, surfacePaths } from "../security/surface.mjs";
import { isMain } from "./is-main.mjs";

const ROOT = resolve(fileURLToPath(import.meta.url), "../..");

const TIER_RISKS = {
  1: "Tier 1: a key leaks or is lost",
  2: "Tier 2: a wrong or unapproved signature",
  3: "Tier 3: a page reaches what it shouldn't",
  4: "Tier 4: the approval preview lies",
  5: "Tier 5: config, dependencies, CI or the release gate",
};

const SLASH_COMMENTS = new Set([".ts", ".tsx", ".mjs", ".cjs", ".js", ".kt", ".java", ".swift", ".gradle"]);
const HASH_COMMENTS = new Set([".yml", ".yaml", ".toml", ".sh", ".properties", ".txt", ".gitignore", ".semgrepignore", ".mobsf"]);
const HASH_COMMENT_NAMES = new Set(["Fastfile", "Appfile", "Gemfile", "CODEOWNERS", "allowed_signers"]);
// Generated or binary: nobody reads these line by line.
const SKIPPED = new Set([".jar", ".lock", ".resolved", ".bat"]);
const SKIPPED_NAMES = new Set(["gradlew"]);
// Listed but counted as no lines, so a budget isn't spent on them: the
// lockfile is checked by osv-scanner, Socket and dependency-review, and
// the message catalogs are strings, about 15,000 lines across eleven languages.
const UNREAD = /^(pnpm-lock\.yaml|packages\/app\/src\/i18n\/messages\/.*)$/;

/**
 * Lines that hold code: blank and comment-only lines are left out, the
 * count auditors quote.
 * @param {string} file
 * @param {string} text
 */
export function codeLines(file, text) {
  const ext = extname(file);
  const slash = SLASH_COMMENTS.has(ext);
  const hash = HASH_COMMENTS.has(ext) || HASH_COMMENT_NAMES.has(basename(file));
  return text.split("\n").filter((raw) => {
    const line = raw.trim();
    if (line === "") return false;
    if (slash && /^(\/\/|\/\*|\*)/.test(line)) return false;
    if (hash && line.startsWith("#")) return false;
    return true;
  }).length;
}

/** @param {string} file */
function counted(file) {
  const name = basename(file);
  if (/\.(test|testing)\./.test(name) || SKIPPED.has(extname(file)) || SKIPPED_NAMES.has(name)) return false;
  // `.swiftpm/` holds Xcode's per-user state; `src/test/` holds Kotlin unit tests.
  return !/(^|\/)(node_modules|build|\.gradle|\.swiftpm|src\/test)\//.test(file);
}

/**
 * The files a surface path covers, sorted, relative to the root.
 * @param {string} root
 * @param {string} path
 * @returns {string[]}
 */
export function filesUnder(root, path) {
  const full = join(root, path);
  if (!statSync(full).isDirectory()) return counted(path) ? [path] : [];
  return readdirSync(full, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .filter(counted)
    .sort();
}

/**
 * The ranked paths of audit-scope.txt.
 * @param {string} text
 * @returns {{ path: string, risk: string }[]}
 */
export function parseAuditScope(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => {
      const match = /^(\S+)\s+(.+)$/.exec(line);
      if (!match) throw new Error(`audit-scope line has no risk: "${line}"`);
      return { path: /** @type {string} */ (match[1]), risk: /** @type {string} */ (match[2]) };
    });
}

/**
 * Every surface file once, in audit order: the ranked paths first, then
 * the rest of surface.txt by tier.
 * @param {string} root
 * @returns {{ path: string, risk: string, files: string[], lines: number }[]}
 */
export function auditRows(root = ROOT) {
  const surfaceText = readFileSync(join(root, "security/surface.txt"), "utf8");
  surfacePaths(surfaceText);
  const ranked = parseAuditScope(readFileSync(join(root, "security/audit-scope.txt"), "utf8"));
  const byTier = parseSurface(surfaceText)
    .map(({ tier, path }) => ({ path, risk: TIER_RISKS[/** @type {1|2|3|4|5} */ (Number(tier))] }))
    .sort((a, b) => a.risk.localeCompare(b.risk));
  const seen = new Set();
  const rows = [];
  for (const { path, risk } of [...ranked, ...byTier]) {
    const files = filesUnder(root, path).filter((file) => !seen.has(file));
    if (files.length === 0) continue;
    for (const file of files) seen.add(file);
    const lines = files.reduce(
      (sum, file) => sum + (UNREAD.test(file) ? 0 : codeLines(file, readFileSync(join(root, file), "utf8"))),
      0,
    );
    rows.push({ path, risk, files, lines });
  }
  return rows;
}

/**
 * A Markdown table of the rows that fit `budget`, then the total and the
 * row that would pass it.
 * @param {{ path: string, risk: string, files: string[], lines: number }[]} rows
 * @param {{ budget?: number, files?: boolean }} [options]
 */
export function formatRows(rows, { budget = Infinity, files = false } = {}) {
  const out = ["| # | Path | Risk | Lines | Total |", "| --- | --- | --- | ---: | ---: |"];
  const included = [];
  let total = 0;
  let next = "";
  for (const [index, row] of rows.entries()) {
    if (total + row.lines > budget) {
      next = ` Next: \`${row.path}\` (${row.lines} lines) would bring it to ${total + row.lines}.`;
      break;
    }
    total += row.lines;
    included.push(...row.files);
    out.push(`| ${index + 1} | \`${row.path}\` | ${row.risk} | ${row.lines} | ${total} |`);
  }
  out.push("", `Total: ${total} lines.${next}`);
  if (files) out.push("", "Files:", "", ...included.map((file) => `- \`${file}\``));
  return out.join("\n");
}

/**
 * `formatRows` output with ANSI colour, line by line. The colour is always
 * on, so piping the output keeps the escape codes.
 * @param {string} text
 */
export function colorize(text) {
  const paint = (/** @type {Parameters<typeof styleText>[0]} */ format, /** @type {string} */ value) =>
    styleText(format, value, { validateStream: false });
  return text
    .split("\n")
    .map((line) => {
      if (line.startsWith("| #")) return paint("bold", line);
      if (line.startsWith("| ---")) return paint("dim", line);
      const row = /^\| (\d+) \| `([^`]+)` \| (.*) \| (\d+) \| (\d+) \|$/.exec(line);
      if (row) {
        const [, index, path, risk, lines, total] = row;
        return `| ${paint("dim", /** @type {string} */ (index))} | ${paint("cyan", `\`${path}\``)} | ${risk} | ${lines} | ${paint("bold", /** @type {string} */ (total))} |`;
      }
      const total = /^(Total: \d+ lines\.)(.*)$/.exec(line);
      if (total) return `${paint(["bold", "green"], /** @type {string} */ (total[1]))}${paint("yellow", /** @type {string} */ (total[2]))}`;
      if (line === "Files:") return paint("bold", line);
      if (line.startsWith("- `")) return paint("cyan", line);
      return line;
    })
    .join("\n");
}

if (isMain(import.meta.url)) {
  const at = process.argv.indexOf("--budget");
  const budget = at === -1 ? Infinity : Number(process.argv[at + 1]);
  if (!(budget > 0)) {
    process.stderr.write("usage: pnpm audit:scope [--budget <lines>] [--files]\n");
    process.exit(1);
  }
  process.stdout.write(`${colorize(formatRows(auditRows(), { budget, files: process.argv.includes("--files") }))}\n`);
}
