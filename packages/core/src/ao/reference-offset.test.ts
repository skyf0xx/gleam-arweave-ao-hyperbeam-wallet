import { describe, expect, it } from "vitest";
import { readByteRange, shortestOffsetLabel } from "./reference-offset";

const headers = (o: Record<string, string>) => new Headers(o);

describe("readByteRange", () => {
  it("reads the range of a data item", () => {
    expect(readByteRange(headers({ offset: "100", "header-length": "20", "data-offset": "120", "data-length": "80" }))).toEqual({
      start: 100n,
      end: 200n,
    });
  });

  it("falls back to content-length unless the body is encoded", () => {
    const base = { offset: "100", "header-length": "20", "data-offset": "120", "content-length": "80" };
    expect(readByteRange(headers(base))).toEqual({ start: 100n, end: 200n });
    expect(readByteRange(headers({ ...base, "content-encoding": "gzip" }))).toBeNull();
  });

  it("rejects a gap between header and data, and non-numeric values", () => {
    expect(readByteRange(headers({ offset: "100", "header-length": "20", "data-offset": "130", "data-length": "80" }))).toBeNull();
    expect(readByteRange(headers({ offset: "1e3", "header-length": "20", "data-offset": "120", "data-length": "80" }))).toBeNull();
    expect(readByteRange(headers({ offset: "100", "header-length": "0", "data-offset": "100", "data-length": "80" }))).toBeNull();
  });
});

describe("shortestOffsetLabel", () => {
  it("picks the unit that gives the shortest number inside the range", () => {
    // 392181333 megabytes = 392181333000000, the first multiple of 1e6 at or past the start.
    expect(shortestOffsetLabel({ start: 392181332500000n, end: 392181333900000n })).toBe("392181333m");
  });

  it("skips a unit whose first multiple lies past the end", () => {
    expect(shortestOffsetLabel({ start: 1_000_449n, end: 1_000_900n })).toBe("1000449");
  });

  it("is undefined for an empty range", () => {
    expect(shortestOffsetLabel({ start: 5n, end: 5n })).toBeUndefined();
  });
});
