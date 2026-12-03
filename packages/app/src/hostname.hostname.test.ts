import { describe, expect, it } from "vitest";
import { hostnameOf, shownHost } from "./hostname";

describe("shownHost", () => {
  it("drops only a leading www.", () => {
    expect(shownHost("www.permatell.xyz")).toBe("permatell.xyz");
    expect(shownHost("app.www.example")).toBe("app.www.example");
    expect(shownHost("wwwexample.com")).toBe("wwwexample.com");
  });
});

describe("hostnameOf", () => {
  it("labels a URL by its host, without the scheme or www.", () => {
    expect(hostnameOf("https://www.permatell.xyz/a?b=1")).toBe("permatell.xyz");
    expect(hostnameOf("https://bazar.arweave.net")).toBe("bazar.arweave.net");
  });

  it("returns text that doesn't parse as it is", () => {
    expect(hostnameOf("not a url")).toBe("not a url");
  });
});
