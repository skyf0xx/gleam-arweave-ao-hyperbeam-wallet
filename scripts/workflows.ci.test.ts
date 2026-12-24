import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const WORKFLOWS = join(import.meta.dirname, "../.github/workflows");

interface Job {
  name: string;
  runsOn: string;
  /** Each step's source lines, joined. */
  steps: string[];
}

/**
 * The jobs of a workflow and the text of each step. Enough YAML for the
 * repo's own workflows: two-space indents, `jobs:` at the top level and
 * each step a `- ` item under `steps:`.
 */
function jobsOf(source: string): Job[] {
  const lines = source.split("\n");
  const jobs: Job[] = [];
  let inJobs = false;
  let job: Job | null = null;
  let stepIndent = -1;
  let step: string[] | null = null;
  const flush = () => {
    if (job && step) job.steps.push(step.join("\n"));
    step = null;
  };
  for (const line of lines) {
    if (/^\S/.test(line)) {
      flush();
      inJobs = line.startsWith("jobs:");
      job = null;
      continue;
    }
    if (!inJobs) continue;
    const jobMatch = /^ {2}([\w-]+):\s*$/.exec(line);
    if (jobMatch) {
      flush();
      job = { name: jobMatch[1]!, runsOn: "", steps: [] };
      jobs.push(job);
      stepIndent = -1;
      continue;
    }
    if (!job) continue;
    const runsOn = /^ {4}runs-on:\s*(\S+)/.exec(line);
    if (runsOn) job.runsOn = runsOn[1]!;
    const stepsMatch = /^(\s+)steps:\s*$/.exec(line);
    if (stepsMatch) {
      flush();
      stepIndent = stepsMatch[1]!.length + 2;
      continue;
    }
    if (stepIndent < 0) continue;
    const indent = line.length - line.trimStart().length;
    if (line.trim() === "") continue;
    if (indent === stepIndent && line.trimStart().startsWith("- ")) {
      flush();
      step = [line];
    } else if (indent > stepIndent && step) {
      step.push(line);
    } else if (indent < stepIndent) {
      flush();
      stepIndent = -1;
    }
  }
  flush();
  return jobs;
}

/** A step's `if:` expression, folded onto one line. */
function conditionOf(step: string): string {
  const match = /- if: (?:>-\n)?([\s\S]*?)\n\s+run:/.exec(step);
  return match ? match[1]!.replace(/\s+/g, " ").trim() : "";
}

function workflow(name: string): string {
  return readFileSync(join(WORKFLOWS, name), "utf8");
}

describe("dependabot-automerge.yml", () => {
  const steps = jobsOf(workflow("dependabot-automerge.yml")).flatMap((job) => job.steps);
  const ghSteps = steps.filter((step) => /\bgh pr (review|merge)\b/.test(step));

  it("merges through one gh step the checks below can see, without approving", () => {
    expect(ghSteps.length).toBe(1);
    expect(ghSteps[0]).not.toMatch(/\bgh pr review\b/);
  });

  it.each([
    "steps.metadata.outputs.update-type != 'version-update:semver-major'",
    "steps.metadata.outputs.package-ecosystem == 'npm_and_yarn'",
    "steps.metadata.outputs.dependency-type == 'direct:development'",
    "steps.metadata.outputs.dependency-group == 'npm-dev-minor-patch'",
    "steps.toolchain.outputs.held == 'false'",
  ])("every gh step requires %s", (condition) => {
    for (const step of ghSteps) {
      const expression = conditionOf(step);
      expect(expression).not.toMatch(/\|\||\$\{\{/);
      expect(expression.split("&&").map((part) => part.trim())).toContain(condition);
    }
  });
});

describe("dependabot.yml build-toolchain group", () => {
  const config = readFileSync(join(import.meta.dirname, "../.github/dependabot.yml"), "utf8");
  const block = /build-toolchain:\n\s+patterns:\n((?:\s+- .+\n)+)/.exec(config);
  const patterns = [...(block?.[1] ?? "").matchAll(/- "?([^"\n]+)"?/g)].map((match) => match[1]!);
  const matches = (name: string) =>
    patterns.some((pattern) => (pattern.endsWith("/*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern));

  it("keeps the same packages out of the group that auto-merges", () => {
    const dev = /npm-dev-minor-patch:\n\s+dependency-type: development\n\s+exclude-patterns:\n((?:\s+- .+\n)+?)\s+update-types:/.exec(config);
    expect([...(dev?.[1] ?? "").matchAll(/- "?([^"\n]+)"?/g)].map((match) => match[1]!)).toEqual(patterns);
  });

  // Runs the step's own script, so its shell matching is what's tested.
  it.each([
    ["vite", "true"],
    ["vitest, vite", "true"],
    ["@vitejs/plugin-react", "true"],
    ["@capacitor/cli", "true"],
    ["", "true"],
    ["vitest, eslint, @types/node", "false"],
  ])("the auto-merge name check on %j says held=%s", (names, held) => {
    const step = workflow("dependabot-automerge.yml").split("- id: toolchain")[1]!;
    const body = /run: \|\n((?: {10}.*\n)+)/.exec(step)![1]!.replace(/^ {10}/gm, "");
    const output = join(mkdtempSync(join(tmpdir(), "automerge-")), "output");
    execFileSync("bash", ["-c", body], { env: { PATH: process.env.PATH, NAMES: names, GITHUB_OUTPUT: output } });
    expect(readFileSync(output, "utf8").trim()).toBe(`held=${held}`);
  });

  it("the auto-merge name check lists every build-toolchain pattern", () => {
    const names = /^\s+(vite \| .+)\) held=true/m.exec(workflow("dependabot-automerge.yml"))?.[1]?.split(" | ");
    expect(names).toEqual(patterns);
  });

  // Dev dependencies of the packages that build or ship code run in the
  // release build or end up in the bundle, so they must never auto-merge.
  // Only type packages and tools outside the release build are left out.
  // `cap sync` writes the native project files the signed app ships, so
  // the Capacitor CLI is part of the build.
  const OUTSIDE_THE_BUILD = new Set(["typescript", "web-ext"]);
  const SHIPPING = ["apps/extension", "apps/mobile", "packages/app", "packages/ui"];

  it.each(SHIPPING)("covers every build-time dev dependency of %s", (dir) => {
    const manifest = JSON.parse(readFileSync(join(import.meta.dirname, "..", dir, "package.json"), "utf8")) as {
      devDependencies?: Record<string, string>;
    };
    const names = Object.keys(manifest.devDependencies ?? {}).filter(
      (name) => !name.startsWith("@types/") && !OUTSIDE_THE_BUILD.has(name),
    );
    expect(names.filter((name) => !matches(name))).toEqual([]);
  });

  // The root manifest isn't in SHIPPING, but what it runs at install time
  // runs in the release build job before the zip is built and hashed.
  it("covers every root dev dependency that runs at install time", () => {
    const root = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as {
      scripts?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const workspace = readFileSync(join(import.meta.dirname, "../pnpm-workspace.yaml"), "utf8");
    const allowedBuilds = [...workspace.matchAll(/^ {2}([\w@/.-]+): true$/gm)].map((match) => match[1]!);
    const prepareBinary = (root.scripts?.prepare ?? "").trim().split(/\s+/)[0] ?? "";
    const runners = [...allowedBuilds, prepareBinary].filter((name) => name in (root.devDependencies ?? {}));
    expect(runners).toContain("lefthook");
    expect(runners.filter((name) => !matches(name))).toEqual([]);
  });
});

describe("every workflow job", () => {
  const files = readdirSync(WORKFLOWS).filter((name) => name.endsWith(".yml"));

  // An install- or build-time exfiltration attempt then leaves an egress
  // record. harden-runner runs on Linux runners only.
  it.each(files)("in %s starts with harden-runner", (file) => {
    for (const job of jobsOf(workflow(file))) {
      if (job.steps.length === 0 || job.runsOn.startsWith("macos")) continue;
      expect(job.steps[0], `${file} ${job.name}`).toMatch(/^\s*- uses: step-security\/harden-runner@[0-9a-f]{40} /);
    }
  });
});

describe("jobsOf", () => {
  it("reads every workflow in .github/workflows", () => {
    for (const file of readdirSync(WORKFLOWS).filter((name) => name.endsWith(".yml"))) {
      expect(jobsOf(workflow(file)).length, file).toBeGreaterThan(0);
    }
  });
});
