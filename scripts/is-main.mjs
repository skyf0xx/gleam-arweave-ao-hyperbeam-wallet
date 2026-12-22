// @ts-check
// A plain .mjs file with JSDoc. Scripts that run on bare Node can import it.
import { resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

/**
 * @param {string} metaUrl
 */
export function isMain(metaUrl) {
  return process.argv[1] !== undefined && metaUrl === pathToFileURL(resolve(process.argv[1])).href;
}
