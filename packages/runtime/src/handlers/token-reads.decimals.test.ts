import { afterEach, describe, expect, it, vi } from "vitest";
import type { NetworkSettings } from "@gleam/core";
import { memoryStorage } from "@gleam/core/src/backup/fixtures.testing.ts";
import { loadTokenMetadata, loadTokenMetadataWithFreshDecimals } from "./token-reads";

const TOKEN = "T".repeat(43);
const SETTINGS: NetworkSettings = {
  gatewayUrl: "https://gateway.example",
  peers: [{ url: "https://peer.example", enabled: true }],
  activePeerUrl: "https://peer.example",
};

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

/** A legacy token: spawn tags with `spawnTags`, and an `Info` reply claiming `info().denomination` decimals. */
function stubToken(spawnTags: Record<string, string>, info: () => { denomination: string } | "down") {
  const tags = Object.entries(spawnTags).map(([name, value]) => ({ name, value }));
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("~process@1.0/compute")) return new Response(null);
    if (url.includes("/dry-run")) {
      const reply = info();
      if (reply === "down") return new Response(null, { status: 502 });
      return Response.json({
        Messages: [{ Tags: [{ name: "Ticker", value: "TKN" }, { name: "Name", value: "Token" }, { name: "Denomination", value: reply.denomination }] }],
      });
    }
    return Response.json({ data: { transactions: { edges: [{ node: { id: TOKEN, tags } }] } } });
  }) as unknown as typeof fetch;
}

/**
 * A legacy token whose spawn tags carry 6 decimals. The settings' gateway
 * answers with `primaryTags()`; the check gateways answer honestly, or not
 * at all while `checksDown()`. `Info` claims `infoDenomination()`.
 */
function stubGateways(primaryTags: () => Record<string, string>, infoDenomination: () => string, checksDown: () => boolean = () => false) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("~process@1.0/compute")) return new Response(null);
    if (url.includes("/dry-run")) {
      return Response.json({
        Messages: [{ Tags: [{ name: "Ticker", value: "TKN" }, { name: "Name", value: "Token" }, { name: "Denomination", value: infoDenomination() }] }],
      });
    }
    const primary = url.startsWith(SETTINGS.gatewayUrl);
    if (!primary && checksDown()) return new Response(null, { status: 502 });
    const tags = Object.entries(primary ? primaryTags() : { "Data-Protocol": "ao", Denomination: "6" }).map(([name, value]) => ({ name, value }));
    return Response.json({ data: { transactions: { edges: [{ node: { id: TOKEN, tags } }] } } });
  }) as unknown as typeof fetch;
}

describe("loadTokenMetadataWithFreshDecimals", () => {
  it("reads a legacy token's Info decimals again and replaces the cached ones", async () => {
    const storage = memoryStorage();
    let denomination = "6";
    stubToken({ "Data-Protocol": "ao" }, () => ({ denomination }));
    expect((await loadTokenMetadata(storage, TOKEN, SETTINGS)).denomination).toBe(6);

    denomination = "12";
    expect((await loadTokenMetadataWithFreshDecimals(storage, TOKEN, SETTINGS)).denomination).toBe(12);
    expect((await loadTokenMetadata(storage, TOKEN, SETTINGS)).denomination).toBe(12);
  });

  it("keeps spawn-tag decimals that Info agrees with", async () => {
    const storage = memoryStorage();
    stubToken({ "Data-Protocol": "ao", Ticker: "TKN", Denomination: "6" }, () => ({ denomination: "6" }));
    await loadTokenMetadata(storage, TOKEN, SETTINGS);
    expect((await loadTokenMetadataWithFreshDecimals(storage, TOKEN, SETTINGS)).denomination).toBe(6);
  });

  it("leaves the scale unknown when Info names other decimals than the spawn tags, and keeps the cached ones", async () => {
    const storage = memoryStorage();
    let denomination = "12";
    stubToken({ "Data-Protocol": "ao", Ticker: "TKN", Denomination: "12" }, () => ({ denomination }));
    await loadTokenMetadata(storage, TOKEN, SETTINGS);

    denomination = "6";
    expect((await loadTokenMetadataWithFreshDecimals(storage, TOKEN, SETTINGS)).denomination).toBeNull();
    expect((await loadTokenMetadata(storage, TOKEN, SETTINGS)).denomination).toBe(12);
  });

  it("keeps the cached decimals when Info can't be read", async () => {
    const storage = memoryStorage();
    let reply: { denomination: string } | "down" = { denomination: "6" };
    stubToken({ "Data-Protocol": "ao" }, () => reply);
    await loadTokenMetadata(storage, TOKEN, SETTINGS);

    reply = "down";
    expect((await loadTokenMetadataWithFreshDecimals(storage, TOKEN, SETTINGS)).denomination).toBe(6);
  });
  it("keeps checked spawn decimals when the settings' gateway alone denies them", async () => {
    const storage = memoryStorage();
    let primaryTags: Record<string, string> = { "Data-Protocol": "ao", Denomination: "6" };
    let info = "6";
    stubGateways(() => primaryTags, () => info);
    expect((await loadTokenMetadata(storage, TOKEN, SETTINGS)).denomination).toBe(6);

    primaryTags = { "Data-Protocol": "ao" };
    info = "12";
    expect((await loadTokenMetadataWithFreshDecimals(storage, TOKEN, SETTINGS)).denomination).toBe(6);
    expect((await loadTokenMetadata(storage, TOKEN, SETTINGS)).denomination).toBe(6);
  });

  it("keeps checked spawn decimals when no check gateway answers", async () => {
    const storage = memoryStorage();
    let primaryTags: Record<string, string> = { "Data-Protocol": "ao", Denomination: "6" };
    let info = "6";
    let checksDown = false;
    stubGateways(() => primaryTags, () => info, () => checksDown);
    expect((await loadTokenMetadata(storage, TOKEN, SETTINGS)).denomination).toBe(6);

    primaryTags = { "Data-Protocol": "ao" };
    info = "12";
    checksDown = true;
    expect((await loadTokenMetadataWithFreshDecimals(storage, TOKEN, SETTINGS)).denomination).toBe(6);
  });
});
