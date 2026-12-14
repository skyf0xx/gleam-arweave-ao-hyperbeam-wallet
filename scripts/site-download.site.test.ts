import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SITE = join(__dirname, "../apps/site");

// The APK links name a release, whose files are immutable once published.
// scripts/publish-latest.sh moves them and latest.json together.
describe("download page APK links", () => {
  const html = readFileSync(join(SITE, "download/index.html"), "utf8");
  const latest = JSON.parse(readFileSync(join(SITE, "latest.json"), "utf8")) as { android: string };
  const links = [...html.matchAll(/href="([^"]*gleam\.apk)"/g)].map((match) => match[1]);

  it("point at the release latest.json names for android", () => {
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toBe(`https://github.com/skyf0xx/gleam-arweave-ao-hyperbeam-wallet/releases/download/v${latest.android}/gleam.apk`);
    }
  });
});
