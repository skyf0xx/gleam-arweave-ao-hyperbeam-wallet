import { describe, expect, it, vi } from "vitest";
import type { CallerContext } from "@gleam/messaging/src/caller.ts";
import { createRuntime } from "./create-runtime";
import { createInMemoryPlatform } from "../testing/index";

const EXTENSION: CallerContext = { tier: "extension" };
const HOME = "https://dapp.example";
const GAME = "https://game.dapp.example";
const TRADE = "https://trade.dapp.example";

async function setup() {
  const platform = createInMemoryPlatform();
  const runtime = createRuntime(platform);
  await runtime.dispatch("createWallet", { name: "Main", password: "correct horse" }, EXTENSION);
  platform.tabs.tabs = [
    { id: 1, url: `${HOME}/` },
    { id: 2, url: `${GAME}/play` },
    { id: 3, url: `${TRADE}/` },
    { id: 4, url: "https://elsewhere.example/" },
  ];
  return { platform, runtime };
}

const modePushes = (sent: Array<{ tabId: number; type: string; data: unknown }>) =>
  sent.filter((entry) => entry.type === "siteWalletMode").map(({ tabId, data }) => ({ tabId, data }));

describe("Use Gleam here covers the whole site", () => {
  it("switches the site's other open tabs, each under its own origin", async () => {
    const { platform, runtime } = await setup();
    platform.tabs.sent.length = 0;

    await runtime.dispatch("useGleamOnSite", { origin: HOME, permissions: ["ACCESS_ADDRESS"] }, EXTENSION);

    expect(modePushes(platform.tabs.sent)).toEqual([
      { tabId: 1, data: { origin: HOME, useGleam: true } },
      { tabId: 2, data: { origin: GAME, useGleam: true } },
      { tabId: 3, data: { origin: TRADE, useGleam: true } },
    ]);
  });

  it("hands the site back when Gleam is stopped on a subdomain, except an origin with its own grant", async () => {
    const { platform, runtime } = await setup();
    await runtime.dispatch("useGleamOnSite", { origin: HOME, permissions: ["ACCESS_ADDRESS"] }, EXTENSION);
    await runtime.dispatch("useGleamOnSite", { origin: GAME, permissions: ["ACCESS_ADDRESS"] }, EXTENSION);
    platform.tabs.sent.length = 0;

    await runtime.dispatch("stopGleamOnSite", { origin: GAME }, EXTENSION);

    expect(modePushes(platform.tabs.sent)).toEqual([
      { tabId: 1, data: { origin: HOME, useGleam: true } },
      { tabId: 2, data: { origin: GAME, useGleam: false } },
      { tabId: 3, data: { origin: TRADE, useGleam: false } },
    ]);
  });
});

describe("the notice after Use Gleam here", () => {
  async function setupNotice(options: { withPort?: boolean } = {}) {
    const showConnected = vi.fn(async () => undefined);
    const platform = createInMemoryPlatform(options.withPort === false ? {} : { siteNotice: { showConnected } });
    const runtime = createRuntime(platform);
    await runtime.dispatch("createWallet", { name: "Main", password: "correct horse" }, EXTENSION);
    platform.tabs.tabs = [{ id: 1, url: `${HOME}/`, favIconUrl: "https://dapp.example/icon.png" }];
    await runtime.dispatch("useGleamOnSite", { origin: HOME, permissions: ["ACCESS_ADDRESS"] }, EXTENSION);
    const connect = (userGesture?: boolean, origin = HOME) =>
      Promise.resolve(runtime.dispatch(
        "providerCall",
        { method: "connect", params: { permissions: ["ACCESS_ADDRESS"], userGesture } },
        { tier: "contentScript", origin, tabId: 1 },
      ));
    return { showConnected, connect, runtime };
  }

  it("shows once, on the first connect the user clicked for", async () => {
    const { showConnected, connect } = await setupNotice();

    await expect(connect(true)).resolves.toEqual({ granted: ["ACCESS_ADDRESS"] });
    await vi.waitFor(() => expect(showConnected).toHaveBeenCalledTimes(1));
    expect(showConnected).toHaveBeenCalledWith({ origin: HOME, favIconUrl: "https://dapp.example/icon.png" });

    await connect(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(showConnected).toHaveBeenCalledTimes(1);
  });

  it("waits through connects the page makes by itself", async () => {
    const { showConnected, connect } = await setupNotice();

    await connect(undefined);
    await connect(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(showConnected).not.toHaveBeenCalled();

    await connect(true);
    await vi.waitFor(() => expect(showConnected).toHaveBeenCalledTimes(1));
  });

  it("never shows for an origin that connected through an approval window", async () => {
    const { showConnected, connect } = await setupNotice();
    // The subdomain uses Gleam through the site's choice, but has no grant.
    void connect(true, GAME).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(showConnected).not.toHaveBeenCalled();
  });

  it("does nothing on a shell without the notice", async () => {
    const { showConnected, connect } = await setupNotice({ withPort: false });
    await expect(connect(true)).resolves.toEqual({ granted: ["ACCESS_ADDRESS"] });
    expect(showConnected).not.toHaveBeenCalled();
  });
});
