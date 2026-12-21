import { describe, expect, it } from "vitest";
import { copiesRegisteredToken, impersonatesRegisteredToken, normalizeTokenLabel } from "./impersonation";

const flagged = (ticker: string, name: string | null = null) => impersonatesRegisteredToken({ ticker, name });

describe("impersonatesRegisteredToken", () => {
  it("catches registry tickers and names in disguise", () => {
    for (const ticker of ["AO", " ao ", "A0", "a\u200Bo", "ＡＯ", "АО", "wAO", "wAR", "AR", "A.R", "Ào"]) {
      expect(flagged(ticker), ticker).toBe(true);
    }
    expect(flagged("FAKE", "Arweave")).toBe(true);
    expect(flagged("FAKE", " ARWEAVE\u200D")).toBe(true);
  });

  it("leaves unrelated tokens alone", () => {
    for (const ticker of ["FODDER", "wUSDC", "AOX", "STAR", "MATRIX", "W"]) {
      expect(flagged(ticker, ticker), ticker).toBe(false);
    }
  });

  it("catches lookalike letters outside the Cyrillic/Greek table", () => {
    expect(normalizeTokenLabel("\u0251O")).toBe("ao");
    expect(normalizeTokenLabel("\u0275")).toBe("o");
    expect(normalizeTokenLabel("\u0585")).toBe("o");
    expect(flagged("\u0251O")).toBe(true);
    expect(flagged("A\u0585")).toBe(true);
  });

  it("flags a label with a letter that no lookalike table folds", () => {
    // Lisu, Coptic and Cherokee letters drawn as AR, AO and AR.
    for (const ticker of ["ꓮꓣ", "Aⲟ", "ᎪᎡ"]) {
      expect(flagged(ticker), ticker).toBe(true);
    }
    expect(flagged("FAKE", "Arweꓮve")).toBe(true);
    expect(flagged("ARꓪ")).toBe(true);
  });

  it("passes labels written in one script, Latin or not", () => {
    for (const label of ["ПЕПЕ", "Złoty", "Straße", "Øre", "ドージ", "토큰", "دينار", "शक्ति", "比特", "Ethereum 以太坊"]) {
      expect(flagged(label, label), label).toBe(false);
    }
  });

  it("catches U+051D, which renders as the Latin w", () => {
    expect(normalizeTokenLabel("Ar\u051Deave")).toBe("arweave");
    expect(flagged("Ar\u051Deave", "Ar\u051Deave")).toBe(true);
  });
});

describe("copiesRegisteredToken", () => {
  const copies = (ticker: string, name: string | null = null) => copiesRegisteredToken({ ticker, name });

  it("catches a registered ticker or name, folded and wrapped", () => {
    for (const ticker of ["AO", "A0", "АО", "wAR", "w\u200BA0", "ARꓪ"]) {
      expect(copies(ticker), ticker).toBe(true);
    }
    expect(copies("FAKE", "Arweave")).toBe(true);
  });

  it("leaves what only the script rule catches to the lookalike flag", () => {
    for (const ticker of ["ꓮꓣ", "ᎪᎡ", "Aⲟ"]) {
      expect(copies(ticker), ticker).toBe(false);
      expect(impersonatesRegisteredToken({ ticker, name: null }), ticker).toBe(true);
    }
  });
});
