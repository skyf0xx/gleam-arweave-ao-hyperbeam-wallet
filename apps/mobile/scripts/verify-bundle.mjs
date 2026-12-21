#!/usr/bin/env node
// @ts-check
// Checks, before anything is signed, that the web bundle inside a native
// project is the one CI published for the tag.
//
//   node apps/mobile/scripts/verify-bundle.mjs <tag> <native-public-dir>
//
// 1. hash(apps/mobile/dist) must equal `mobileBundleSha256` in the tag's
//    release-manifest.json (fetched like scripts/verify-release.sh does);
// 2. hash(<native-public-dir>) must equal hash(dist), so `cap sync` copied
//    exactly the bundle that was checked;
// 3. what `cap sync` writes beside the bundle carries no code or server:
//    cordova.js and cordova_plugins.js are empty, and the generated
//    capacitor.config.json next to the public dir has no `server` key.
//
// GLEAM_ALLOW_UNVERIFIED_BUNDLE=1 skips step 1 only, for a release whose
// manifest has no `mobileBundleSha256`. Step 2 always runs.
// GLEAM_RELEASE_BASE_URL overrides the download base for
// verify-bundle.release.test.ts only, which sets GLEAM_VERIFY_BUNDLE_TEST=1,
// as scripts/pack-release.sh does: a manifest from anywhere else would pass
// any bundle. When the base doesn't serve the manifest, gh downloads it
// from the draft release.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import console from "node:console";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { hashDirectory } from "./bundle-hash.mjs";

if (process.env.GLEAM_RELEASE_BASE_URL && process.env.GLEAM_VERIFY_BUNDLE_TEST !== "1") {
  console.error("FAIL GLEAM_RELEASE_BASE_URL is for verify-bundle.release.test.ts only; unset it");
  process.exit(1);
}
const BASE_URL =
  process.env.GLEAM_RELEASE_BASE_URL ?? "https://github.com/skyf0xx/gleam-arweave-ao-hyperbeam-wallet/releases/download";
const REPO = "skyf0xx/gleam-arweave-ao-hyperbeam-wallet";
// `cap sync` adds these two files next to the copied bundle. Gleam uses no
// Cordova plugins, so both are empty.
const SYNC_ADDED = ["cordova.js", "cordova_plugins.js"];

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  console.error(`FAIL ${message}`);
  process.exit(1);
}

/**
 * A release stays a draft until its APK is uploaded, and a draft has no
 * public download URL, so this falls back to gh's authenticated one, as
 * scripts/pack-release.sh does.
 * @param {string} tag
 */
function fetchManifest(tag) {
  try {
    return execFileSync("curl", ["-fsSL", "--proto", "=https,file", `${BASE_URL}/${tag}/release-manifest.json`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return execFileSync("gh", ["release", "download", tag, "--repo", REPO, "--pattern", "release-manifest.json", "--output", "-"], {
      encoding: "utf8",
    });
  }
}

const [tag, nativeDir] = process.argv.slice(2);
if (!/^v\d+\.\d+\.\d+$/.test(tag ?? "") || !nativeDir) {
  console.error("usage: verify-bundle.mjs v<major>.<minor>.<patch> <native-public-dir>");
  process.exit(2);
}

const dist = resolve(dirname(fileURLToPath(import.meta.url)), "../dist");
for (const dir of [dist, nativeDir]) {
  if (!existsSync(dir)) fail(`${dir} does not exist; run the prepare lane first`);
}
const distHash = hashDirectory(dist);

if (process.env.GLEAM_ALLOW_UNVERIFIED_BUNDLE === "1") {
  console.warn("WARNING: GLEAM_ALLOW_UNVERIFIED_BUNDLE=1, so the bundle is NOT compared with the release manifest.");
} else {
  let manifest;
  try {
    manifest = JSON.parse(fetchManifest(tag));
  } catch (err) {
    fail(`could not fetch or parse release-manifest.json for ${tag}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (manifest.tag !== tag) fail(`manifest is for ${manifest.tag}, not ${tag}`);
  if (typeof manifest.mobileBundleSha256 !== "string" || !/^[0-9a-f]{64}$/.test(manifest.mobileBundleSha256)) {
    fail(`release-manifest.json for ${tag} has no mobileBundleSha256`);
  }
  if (manifest.mobileBundleSha256 !== distHash) {
    fail(`dist hash ${distHash} differs from the manifest's ${manifest.mobileBundleSha256}`);
  }
  console.log(`PASS dist matches the manifest (${distHash})`);
}

const nativeHash = hashDirectory(join(nativeDir), { exclude: SYNC_ADDED });
if (nativeHash !== distHash) fail(`${nativeDir} hash ${nativeHash} differs from dist ${distHash}; run the prepare lane`);
console.log(`PASS ${nativeDir} matches dist`);

for (const name of SYNC_ADDED) {
  const file = join(nativeDir, name);
  if (existsSync(file) && statSync(file).size !== 0) fail(`${file} is not empty; Gleam uses no Cordova plugins`);
}
const configPath = join(dirname(resolve(nativeDir)), "capacitor.config.json");
if (!existsSync(configPath)) fail(`${configPath} does not exist; run the prepare lane`);
let config;
try {
  config = JSON.parse(readFileSync(configPath, "utf8"));
} catch {
  fail(`${configPath} is not JSON`);
}
if (typeof config !== "object" || config === null || "server" in config) fail(`${configPath} sets a server`);
console.log("PASS cap sync added no code or server");
