import { describe, expect, it } from "vitest";
import { discoverReferences } from "./references";

const WALLET = "W".repeat(43);
const OTHER = "O".repeat(43);
const GATEWAY = "https://gw.test";
const id = (c: string) => c.repeat(43);

type Tags = Record<string, string>;
interface Msg {
  id: string;
  owner: string;
  height?: number;
  tags: Tags;
}

const reference = (c: string, tags: Tags = {}, owner = WALLET, height: number | null = 10): Msg => ({
  id: id(c),
  owner,
  ...(height ? { height } : {}),
  tags: { device: "reference@1.0", "reference-value": "https://example.com", ...tags },
});
const update = (c: string, of: string, tags: Tags = {}, owner = WALLET, height: number | null = 20): Msg => ({
  id: id(c),
  owner,
  ...(height ? { height } : {}),
  tags: { "reference-id": id(of), timestamp: "5", "reference-value": "https://new.example", ...tags },
});

function stubFetch(messages: Msg[], raw: Record<string, Record<string, string>> = {}) {
  const queries: Array<Record<string, unknown>> = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (init?.method === "HEAD") {
      const headers = raw[url.pathname.replace("/raw/", "")];
      return headers ? new Response(null, { headers }) : new Response(null, { status: 404 });
    }
    const { variables } = JSON.parse(String(init?.body)) as { variables: { owners?: string[]; tags: Array<{ name: string; values: string[] }> } };
    queries.push(variables);
    const wants = (name: string) => variables.tags.find((tag) => tag.name === name)?.values;
    const edges = messages
      .filter((m) => !variables.owners || variables.owners.includes(m.owner))
      .filter((m) => !wants("device") || wants("device")!.includes(m.tags.device ?? ""))
      .filter((m) => !wants("authority") || wants("authority")!.includes(m.tags.authority ?? ""))
      .filter((m) => !wants("reference-id") || wants("reference-id")!.includes(m.tags["reference-id"] ?? ""))
      .map((m) => ({
        cursor: m.id,
        node: {
          id: m.id,
          owner: { address: m.owner },
          block: m.height ? { height: m.height } : null,
          tags: Object.entries(m.tags).map(([name, value]) => ({ name, value })),
        },
      }));
    return Response.json({ data: { transactions: { pageInfo: { hasNextPage: false }, edges } } });
  }) as typeof fetch;
  return { impl, queries };
}

const run = (messages: Msg[], raw?: Record<string, Record<string, string>>) =>
  discoverReferences({ address: WALLET, gatewayUrl: GATEWAY, fetchImpl: stubFetch(messages, raw).impl });

describe("discoverReferences", () => {
  it("lists a reference the wallet owns, with its target", async () => {
    await expect(run([reference("A")])).resolves.toEqual([{ id: id("A"), target: "https://example.com", blockHeight: 10, updates: [] }]);
  });

  it("lists a reference whose authority is the wallet, even from another owner", async () => {
    const found = await run([reference("A", { authority: WALLET }, OTHER)]);
    expect(found.map((r) => r.id)).toEqual([id("A")]);
  });

  it("skips a reference owned by the wallet whose authority is someone else", async () => {
    await expect(run([reference("A", { authority: OTHER })])).resolves.toEqual([]);
  });

  it("skips update messages and other devices", async () => {
    const other = reference("B");
    other.tags.device = "process@1.0";
    await expect(run([update("U", "A"), other])).resolves.toEqual([]);
  });

  it("applies the newest update from the controller and keeps the history", async () => {
    const found = await run([
      reference("A", { timestamp: "1" }),
      update("U", "A", { timestamp: "5", "reference-value": "https://mid.example" }),
      update("V", "A", { timestamp: "9", "reference-value": "https://last.example" }),
    ]);
    expect(found[0]?.target).toBe("https://last.example");
    expect(found[0]?.updates.map((u) => [u.id, u.target, u.timestamp])).toEqual([
      [id("V"), "https://last.example", 9],
      [id("U"), "https://mid.example", 5],
    ]);
  });

  it("keeps the reference's own target when an update is older", async () => {
    const found = await run([reference("A", { timestamp: "8" }), update("U", "A", { timestamp: "3" })]);
    expect(found[0]?.target).toBe("https://example.com");
    expect(found[0]?.updates).toHaveLength(1);
  });

  it("ignores an update from anyone but the controller", async () => {
    const found = await run([reference("A"), update("U", "A", {}, OTHER)]);
    expect(found[0]?.updates).toEqual([]);
    expect(found[0]?.target).toBe("https://example.com");
  });

  it("follows the authority as the controller of updates", async () => {
    const found = await run([reference("A", { authority: WALLET }, OTHER), update("U", "A", { timestamp: "9" }), update("V", "A", { timestamp: "99" }, OTHER)]);
    expect(found[0]?.updates.map((u) => u.id)).toEqual([id("U")]);
  });

  it("drops a target that is too long or holds control characters", async () => {
    const found = await run([
      reference("A", { "reference-value": "x".repeat(4097) }),
      reference("B", { "reference-value": "ok\u0007bad" }),
      reference("C"),
      update("U", "C", { "reference-value": "a\nb", timestamp: "9" }),
    ]);
    const byId = Object.fromEntries(found.map((r) => [r.id, r]));
    expect(byId[id("A")]?.target).toBeUndefined();
    expect(byId[id("B")]?.target).toBeUndefined();
    expect(byId[id("C")]?.target).toBe("https://example.com");
    expect(byId[id("C")]?.updates).toEqual([]);
  });

  it("skips a message that repeats a tag name", async () => {
    const dupe = reference("A");
    const impl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "HEAD") return new Response(null, { status: 404 });
      return Response.json({
        data: {
          transactions: {
            pageInfo: { hasNextPage: false },
            edges: [
              {
                cursor: "c",
                node: {
                  id: dupe.id,
                  owner: { address: WALLET },
                  block: null,
                  tags: [
                    { name: "device", value: "reference@1.0" },
                    { name: "device", value: "reference@1.0" },
                  ],
                },
              },
            ],
          },
        },
      });
    }) as typeof fetch;
    await expect(discoverReferences({ address: WALLET, gatewayUrl: GATEWAY, fetchImpl: impl })).resolves.toEqual([]);
  });

  it("forms the offset name from the message's byte range", async () => {
    const found = await run([reference("A")], {
      [id("A")]: { offset: "392181332500000", "header-length": "500", "data-offset": "392181332500500", "data-length": "1000000" },
    });
    expect(found[0]?.offsetName).toBe("392181333m.arweave.net");
  });

  it("leaves the offset name off when the gateway can't give a range", async () => {
    const found = await run([reference("A")]);
    expect(found[0]?.offsetName).toBeUndefined();
  });

  it("throws when the gateway fails, so an outage isn't an empty list", async () => {
    const impl = (async () => new Response("x", { status: 500 })) as typeof fetch;
    await expect(discoverReferences({ address: WALLET, gatewayUrl: GATEWAY, fetchImpl: impl })).rejects.toThrow();
  });

  it("rejects a reply of the wrong shape", async () => {
    const impl = (async () => Response.json({ data: { transactions: { edges: [{ node: { id: 5 } }] } } })) as typeof fetch;
    await expect(discoverReferences({ address: WALLET, gatewayUrl: GATEWAY, fetchImpl: impl })).rejects.toThrow();
  });
});
