#!/usr/bin/env node
// @ts-check
// Both stores reject a build number they have already seen. Build numbers therefore count up with each release.
// Android reads its version from version.properties, not build.gradle. The second file is on the security surface.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { isMain } from "./is-main.mjs";

const EXTENSION = "apps/extension/package.json";
const MOBILE = "apps/mobile/package.json";
const PBXPROJ = "apps/mobile/ios/App/App.xcodeproj/project.pbxproj";
const PROPERTIES = "apps/mobile/android/app/version.properties";

const MARKETING = /^(\s*MARKETING_VERSION = )([^;\s]+)(;\s*)$/gm;
const BUILD = /^(\s*CURRENT_PROJECT_VERSION = )([^;\s]+)(;\s*)$/gm;
const PROP_CODE = /^(versionCode=)(.*?)(\s*)$/gm;
const PROP_NAME = /^(versionName=)(.*?)(\s*)$/gm;

/** @param {string} root @param {string} rel */
const read = (root, rel) => readFileSync(join(root, rel), "utf8");

/**
 * @param {string} text @param {RegExp} re @param {number} count @param {string} label
 */
function uniform(text, re, count, label) {
  const values = [...text.matchAll(re)].map((m) => m[2]);
  if (values.length !== count) throw new Error(`${label}: expected ${count} line(s), found ${values.length}`);
  if (new Set(values).size !== 1) throw new Error(`${label}: lines disagree (${values.join(", ")})`);
  return values[0];
}

/** @param {string} root */
export function readVersions(root) {
  const pbx = read(root, PBXPROJ);
  const props = read(root, PROPERTIES);
  const iosBuild = uniform(pbx, BUILD, 2, "CURRENT_PROJECT_VERSION in project.pbxproj");
  const androidCode = uniform(props, PROP_CODE, 1, "versionCode in version.properties");
  if (!/^\d+$/.test(androidCode)) throw new Error(`versionCode is not an integer: ${androidCode}`);
  if (!/^\d+$/.test(iosBuild)) throw new Error(`CURRENT_PROJECT_VERSION is not an integer: ${iosBuild}`);
  return {
    extension: JSON.parse(read(root, EXTENSION)).version,
    mobile: JSON.parse(read(root, MOBILE)).version,
    iosMarketing: uniform(pbx, MARKETING, 2, "MARKETING_VERSION in project.pbxproj"),
    iosBuild: Number(iosBuild),
    androidName: uniform(props, PROP_NAME, 1, "versionName in version.properties"),
    androidCode: Number(androidCode),
  };
}

/** @param {string} text @param {RegExp} re @param {string} value */
const replaceValue = (text, re, value) => text.replace(re, (_, pre, _old, post) => `${pre}${value}${post}`);

/**
 * @param {string} root @param {string} next
 */
export function writeVersions(root, next) {
  const current = readVersions(root);

  for (const rel of [EXTENSION, MOBILE]) {
    const json = JSON.parse(read(root, rel));
    json.version = next;
    writeFileSync(join(root, rel), `${JSON.stringify(json, null, 2)}\n`);
  }

  let pbx = read(root, PBXPROJ);
  pbx = replaceValue(pbx, MARKETING, next);
  pbx = replaceValue(pbx, BUILD, String(current.iosBuild + 1));
  writeFileSync(join(root, PBXPROJ), pbx);

  let props = read(root, PROPERTIES);
  props = replaceValue(props, PROP_NAME, next);
  props = replaceValue(props, PROP_CODE, String(current.androidCode + 1));
  writeFileSync(join(root, PROPERTIES), props);

  return [EXTENSION, MOBILE, PBXPROJ, PROPERTIES];
}

/** @param {string} root @param {string} version */
export function checkVersions(root, version) {
  const v = readVersions(root);
  const wrong = /** @type {const} */ (["extension", "mobile", "iosMarketing", "androidName"])
    .filter((k) => v[k] !== version)
    .map((k) => `${k} is ${v[k]}`);
  if (wrong.length > 0) throw new Error(`versions do not match ${version}: ${wrong.join(", ")}`);
}

if (isMain(import.meta.url)) {
  const [flag, version] = process.argv.slice(2);
  if (flag !== "--check" || !version) {
    process.stderr.write("usage: app-versions.mjs --check <version>\n");
    process.exit(2);
  }
  try {
    checkVersions(process.cwd(), version);
    process.stdout.write(`OK all app versions are ${version}\n`);
  } catch (e) {
    process.stderr.write(`FAIL ${/** @type {Error} */ (e).message}\n`);
    process.exit(1);
  }
}
