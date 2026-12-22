#!/usr/bin/env node
// @ts-check
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import process from "node:process";
import { parseArgs } from "node:util";
import { checkVersions, readVersions, writeVersions } from "./app-versions.mjs";
import { CHANGELOG_FILE, readChangelogSection } from "./changelog.mjs";
import { assertCleanBranch, git, repoRoot, runGate } from "./release-gate.mjs";
import { fetchScorecardScore, writeReadmeBadges } from "./readme-badges.mjs";
import { checkWellKnown } from "./well-known.mjs";

const REMOTE = "origin";
const BRANCH = "master";
const WELL_KNOWN_REQUIRED = true;

/**
 * @param {string} reason
 * @returns {never}
 */
function refuse(reason) {
  process.stderr.write(`release:all refused: ${reason}\n`);
  process.exit(1);
}

/** @param {string} cmd @param {string[]} args @param {string} cwd */
function run(cmd, args, cwd) {
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
/** @param {string} prompt */
async function pause(prompt) {
  await rl.question(`\n${prompt} (press enter to continue) `);
}

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: { key: { type: "string" }, kdbx: { type: "string" } },
  allowPositionals: true,
  strict: false,
});
const bump = positionals.find((a) => ["major", "minor", "patch"].includes(a));
if (!bump) refuse('pass a bump type: "major", "minor" or "patch"');
const key = (typeof values.key === "string" ? values.key : undefined) ?? process.env.GLEAM_CWS_KEY;
const kdbx = (typeof values.kdbx === "string" ? values.kdbx : undefined) ?? process.env.GLEAM_CWS_KDBX;
if (key && kdbx) refuse("both a KeePassXC database and a key file given; pass only one");
if (!key && !kdbx) refuse("no private key given: pass --kdbx <path> or --key <path>, or set GLEAM_CWS_KDBX or GLEAM_CWS_KEY");
const signWith = kdbx ? ["--kdbx", kdbx] : ["--key", /** @type {string} */ (key)];

const root = repoRoot(process.cwd());
if (root === null) refuse("not inside a git repository");
assertCleanBranch(root, BRANCH, `; start release:all from ${BRANCH}`, refuse, [CHANGELOG_FILE]);

const current = readVersions(root).extension;
const [maj, min, patch] = current.split(".").map(Number);
const next =
  bump === "major" ? `${maj + 1}.0.0` : bump === "minor" ? `${maj}.${min + 1}.0` : `${maj}.${min}.${patch + 1}`;

try {
  readChangelogSection(root, next);
} catch (error) {
  refuse(/** @type {Error} */ (error).message);
}

process.stdout.write(`== Stage 1: bump ${current} -> ${next} ==\n`);
const changed = writeVersions(root, next);
changed.push(...(await writeReadmeBadges(root, next, await fetchScorecardScore())));

const bumpBranch = `release/v${next}`;
run("git", ["checkout", "-b", bumpBranch], root);
if (git(root, ["status", "--porcelain", "--", CHANGELOG_FILE]).out !== "") {
  run("git", ["add", "--", CHANGELOG_FILE], root);
  run("git", ["commit", "-m", `docs(changelog): v${next}`], root);
}
run("git", ["add", "--", ...changed], root);
run("git", ["commit", "-m", `chore: bump version to ${next}`], root);
run("git", ["push", "-u", REMOTE, bumpBranch], root);
run(
  "gh",
  ["pr", "create", "--title", `chore: bump version to ${next}`, "--body", `Release prep for v${next}.`, "--base", BRANCH],
  root,
);

process.stdout.write(
  `\nOpened a PR for the version bump. Before merging, check security/audits/v${next}.md exists,\n` +
    "has no open critical/high findings, and audits a commit already on master —\n" +
    "release-gate.mjs refuses to tag without it.\n",
);
await pause("Merge the PR, then");

process.stdout.write("\n== Stage 2: tag and push ==\n");
run("git", ["checkout", BRANCH], root);
run("git", ["pull", "--ff-only", REMOTE, BRANCH], root);

const gate = runGate({ cwd: root });
if (!gate.ok) refuse(`release gate still failing after merge: ${gate.reason}`);
if (gate.version !== next) refuse(`master's version is ${gate.version}, expected ${next}`);

try {
  checkVersions(root, next);
} catch (e) {
  refuse(/** @type {Error} */ (e).message);
}

const wellKnown = await checkWellKnown();
if (wellKnown.length > 0) {
  const detail = wellKnown.map((p) => `  ${p}`).join("\n");
  if (WELL_KNOWN_REQUIRED) refuse(`invite-link .well-known files are not served correctly:\n${detail}`);
  process.stdout.write(`WARNING: invite-link .well-known files are not served correctly:\n${detail}\n`);
}

process.stdout.write(`about to create signed tag v${next} and push it to ${REMOTE}\n`);
await pause(`Confirm you want to tag and push v${next},`);
run("node", ["scripts/release.mjs", "--yes"], root);

process.stdout.write("\n== Stage 3: CI build ==\n");
process.stdout.write(`release.yml is now building and attesting v${next} from the pushed tag.\n`);
await pause(`Watch it finish, confirm the draft GitHub Release for v${next} has its zip and release-manifest.json, then`);

await pause(
  `In another terminal session, run scripts/verify-release.sh v${next} and check it passes, then`,
);

rl.close();
process.stdout.write("\n== Stage 4: verify and sign ==\n");
run("scripts/pack-release.sh", [`v${next}`, ...signWith], root);

process.stdout.write(
  `\n== Stage 5 ==\nUpload ${root}/v${next}.crx to the Chrome Web Store Developer Dashboard.\n` +
    "That step stays manual: no store credentials live in this script or in CI.\n",
);
