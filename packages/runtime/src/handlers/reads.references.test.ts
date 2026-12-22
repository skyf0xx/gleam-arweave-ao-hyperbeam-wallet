import { afterEach, describe, expect, it, vi } from "vitest";
import type { StoragePort } from "@gleam/core";
import { ReadsHandler } from "./reads";

const ADDRESS = "W".repeat(43);
const REF = "R".repeat(43);

const storage: StoragePort = {
  async get() {
    return null;
  },
  async set() {},
  async setMany() {},
  async remove() {},
  watch() {
    return () => {};
  },
};

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("ReadsHandler: getReferences", () => {
  it("lists the references the address controls from the gateway", async () => {
    const queried: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "HEAD") return new Response(null, { status: 404 });
      queried.push(String(input));
      const { variables } = JSON.parse(String(init?.body)) as { variables: { owners?: string[]; tags: Array<{ name: string }> } };
      const own = variables.owners?.includes(ADDRESS) && variables.tags.some((tag) => tag.name === "device") && !variables.tags.some((tag) => tag.name === "reference-id");
      const edges = own
        ? [
            {
              cursor: "c",
              node: {
                id: REF,
                owner: { address: ADDRESS },
                block: { height: 3 },
                tags: [
                  { name: "device", value: "reference@1.0" },
                  { name: "reference-value", value: "https://example.com" },
                ],
              },
            },
          ]
        : [];
      return Response.json({ data: { transactions: { pageInfo: { hasNextPage: false }, edges } } });
    }) as unknown as typeof fetch;

    await expect(new ReadsHandler(storage).getReferences({ address: ADDRESS })).resolves.toEqual([
      { id: REF, target: "https://example.com", blockHeight: 3, updates: [] },
    ]);
    expect(queried.every((url) => url.endsWith("/graphql"))).toBe(true);
  });
});
