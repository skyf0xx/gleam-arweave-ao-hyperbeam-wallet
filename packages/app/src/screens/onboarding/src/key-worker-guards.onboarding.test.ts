import { describe, expect, it } from "vitest";
import { isFromOwner, isPhraseWords } from "./key-worker-guards";

const PHRASE = "legal winner thank year wave sausage worth useful legal winner thank yellow".split(" ");

describe("key worker guards", () => {
  it("accepts messages from the page that created the worker", () => {
    expect(isFromOwner(new MessageEvent("message", { origin: "" }))).toBe(true);
    expect(isFromOwner(new MessageEvent("message", { origin: self.location.origin }))).toBe(true);
  });

  it("refuses a message from any other origin", () => {
    expect(isFromOwner(new MessageEvent("message", { origin: "https://evil.example" }))).toBe(false);
  });

  it("only takes 12 to 24 lowercase wordlist-shaped words", () => {
    expect(isPhraseWords(PHRASE)).toBe(true);
    expect(isPhraseWords(PHRASE.slice(0, 11))).toBe(false);
    expect(isPhraseWords([...PHRASE.slice(0, 11), "Legal"])).toBe(false);
    expect(isPhraseWords([...PHRASE.slice(0, 11), 7])).toBe(false);
    expect(isPhraseWords(PHRASE.join(" "))).toBe(false);
  });
});
