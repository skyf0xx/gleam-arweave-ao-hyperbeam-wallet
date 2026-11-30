import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { surfacePaths } from "../security/surface.mjs";
import { auditRows, codeLines, colorize, filesUnder, formatRows, parseAuditScope } from "./audit-scope.mjs";

const ROOT = resolve(__dirname, "..");
const read = (file: string) => readFileSync(resolve(ROOT, file), "utf8");

const surfaceFiles = new Set(surfacePaths(read("security/surface.txt")).flatMap((path) => filesUnder(ROOT, path)));

describe("security/audit-scope.txt", () => {
  const ranked = parseAuditScope(read("security/audit-scope.txt"));

  it("ranks only files on the security surface", () => {
    for (const { path } of ranked) {
      const files = filesUnder(ROOT, path);
      expect(files.length, `${path} covers no files`).toBeGreaterThan(0);
      for (const file of files) expect(surfaceFiles.has(file), `${file} is not on the surface`).toBe(true);
    }
  });

  it("names each path once", () => {
    const paths = ranked.map((entry) => entry.path);
    expect(new Set(paths).size).toBe(paths.length);
  });
});

describe("auditRows", () => {
  const rows = auditRows(ROOT);

  it("leaves out Xcode user state and native unit tests", () => {
    const listed = rows.flatMap((row) => row.files);
    expect(listed.filter((file) => /\/\.swiftpm\/|\/src\/test\//.test(file))).toEqual([]);
  });

  it("lists the lockfile and message catalogs without counting their lines", () => {
    const row = (path: string) => rows.find((entry) => entry.path === path);
    expect(row("pnpm-lock.yaml")?.lines).toBe(0);
    const i18n = row("packages/app/src/i18n/");
    expect(i18n?.files.some((file) => file.includes("/messages/"))).toBe(true);
    expect(i18n?.lines).toBeLessThan(1000);
  });

  it("lists every surface file once", () => {
    const listed = rows.flatMap((row) => row.files);
    expect(new Set(listed).size).toBe(listed.length);
    expect(new Set(listed)).toEqual(surfaceFiles);
  });

  it("starts with the ranked paths, in order", () => {
    const ranked = parseAuditScope(read("security/audit-scope.txt")).map((entry) => entry.path);
    expect(rows.slice(0, ranked.length).map((row) => row.path)).toEqual(ranked);
  });
});

describe("codeLines", () => {
  it("leaves out blank and comment-only lines", () => {
    const text = ["// a comment", "/**", " * a doc line", " */", "", "const a = 1; // trailing", "  return a;"].join("\n");
    expect(codeLines("x.ts", text)).toBe(2);
    expect(codeLines("x.yml", "# comment\n\nkey: value\n")).toBe(1);
    expect(codeLines("x.json", '{\n\n  "a": 1\n}')).toBe(3);
  });
});

describe("formatRows", () => {
  const rows = [
    { path: "a.ts", risk: "A", files: ["a.ts"], lines: 600 },
    { path: "b.ts", risk: "B", files: ["b.ts"], lines: 500 },
    { path: "c.ts", risk: "C", files: ["c.ts"], lines: 900 },
  ];

  it("stops at the budget and names the next row", () => {
    const out = formatRows(rows, { budget: 1500 });
    expect(out).toContain("| 2 | `b.ts` | B | 500 | 1100 |");
    expect(out).not.toContain("| 3 |");
    expect(out).toContain("Total: 1100 lines. Next: `c.ts` (900 lines) would bring it to 2000.");
  });

  it("lists the files that fit", () => {
    expect(formatRows(rows, { budget: 700, files: true })).toMatch(/Files:\n\n- `a.ts`$/);
  });
});

describe("colorize", () => {
  it("adds colour and leaves the text as formatRows wrote it", () => {
    const plain = formatRows([{ path: "a.ts", risk: "A", files: ["a.ts"], lines: 600 }], { files: true });
    const coloured = colorize(plain);
    expect(coloured).toContain("\u001b[");
    // eslint-disable-next-line no-control-regex
    expect(coloured.replace(/\u001b\[\d+m/g, "")).toBe(plain);
  });
});
