import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SITE_MESSAGES } from "../packages/runtime/src/dispatch/methods";

const threatModel = readFileSync(join(import.meta.dirname, "THREAT_MODEL.md"), "utf8");
const attackers = readFileSync(join(import.meta.dirname, "threat-model", "attackers.md"), "utf8");

describe("docs/THREAT_MODEL.md", () => {
  // The overview stays a two-minute read. Detail goes in docs/threat-model/.
  it("stays an overview", () => {
    expect(threatModel.split("\n").length).toBeLessThanOrEqual(105);
  });

  // The site is the one sender besides dApps that can reach the wallet, so
  // every message it can send belongs in the attacker table.
  it.each(Object.keys(SITE_MESSAGES))("names site message %s", (type) => {
    expect(attackers).toContain(`\`${type}\``);
  });
});
