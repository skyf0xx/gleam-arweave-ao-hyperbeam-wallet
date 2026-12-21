#!/usr/bin/env node
// @ts-check

import { spawnSync } from "node:child_process";
import console from "node:console";
import process from "node:process";
import { FILE_SIZE_CAPS, MAX_LINES } from "./file-size-caps.mjs";

/** @param {string} title @param {string[]} command @returns {number} */
function section(title, command) {
  console.log(`\n== ${title}\n`);
  const result = spawnSync("pnpm", ["exec", ...command], { stdio: "inherit" });
  if (result.error || result.status === null) {
    console.error(`${command[0]} did not run: ${result.error?.message ?? result.signal}`);
    process.exit(2);
  }
  return result.status;
}

const knipClean = section("Unused files, exports and dependencies (knip)", ["knip"]) === 0;
section("Copied blocks (jscpd)", ["jscpd"]);

console.log(`\n== Files over ${MAX_LINES} code lines (caps in scripts/file-size-caps.mjs)\n`);
const capped = Object.entries(FILE_SIZE_CAPS).sort(([, a], [, b]) => b - a);
for (const [file, cap] of capped) console.log(`${String(cap).padStart(6)}  ${file}`);
if (capped.length === 0) console.log("None.");

console.log(`\nknip: ${knipClean ? "clean" : "findings above"} · capped files: ${capped.length}`);
