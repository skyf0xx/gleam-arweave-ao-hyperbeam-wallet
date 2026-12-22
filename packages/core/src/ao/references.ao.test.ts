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
const update = (c: string, of: string): Msg => ({
  id: id(c),
  owner: WALLET,
  height: 20,
  tags: { device: "reference@1.0", "reference-id": id(of), "reference-value": "https://new.example" },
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
  it("lists a reference the wallet owns", async () => {
    await expect(run([reference("A")])).resolves.toEqual([{ id: id("A"), blockHeight: 10 }]);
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
