import { describe, expect, it } from "vitest";
import { formatTickerText } from "./ticker-text";

describe("formatTickerText", () => {
  it.each([
    [0, "0"],
    [0.0052, ".0052"],
    [0.052, ".052"],
    [0.52, ".52"],
    [0.5, ".50"],
    [0.9996, ".9996"],
    [1.234, "1.234"],
    [2, "2.00"],
    [2.001, "2.001"],
    [4.2, "4.20"],
    [12, "12.00"],
    [12.5, "12.50"],
    [12.34, "12.34"],
    [99.99, "99.99"],
    [123.4, "123.4"],
    [999.6, "999.6"],
    [100, "100.0"],
    [1234, "1234"],
    [9999.9, "10K"],
    [15_000, "15K"],
    [12_345, "12K"],
    [123_456, "123K"],
    [1_234_567, "1.2M"],
    [12_300_000_000, "12B"],
  ])("shows %s as %s", (value, text) => {
    expect(formatTickerText(value)).toBe(text);
  });

  it("never runs past four characters, not counting the decimal point", () => {
    for (const value of [0.0001, 0.3, 7.77, 55.55, 888.8, 9999.9, 99_999, 654_321, 9.9e7, 1e12]) {
      expect(formatTickerText(value).replace(".", "").length).toBeLessThanOrEqual(4);
    }
  });

  it("is empty for a value that isn't a price", () => {
    expect(formatTickerText(Number.NaN)).toBe("");
    expect(formatTickerText(-1)).toBe("");
    expect(formatTickerText(Number.POSITIVE_INFINITY)).toBe("");
  });
});
