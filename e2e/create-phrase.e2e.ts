import { chromium, expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Creating a wallet from a new phrase derives its key in a Web Worker,
 * which the unit tests stand in for. Here the built extension creates a
 * phrase, checks the copy and saves the wallet, and its storage is then
 * searched for the words.
 */
const extensionPath = fileURLToPath(new URL("../apps/extension/.output/chrome-mv3", import.meta.url));
const PASSWORD = "correct horse battery staple 42";

/** The page scrolls when content is taller than the popup. */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

test("creates a wallet from a new phrase and stores none of its words", async () => {
  if (!existsSync(extensionPath)) throw new Error(`No build at ${extensionPath}; run \`pnpm wxt:build\` first.`);
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    viewport: { width: 400, height: 600 },
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  try {
    await context.route(/^https:/, (route) => route.abort());
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent("serviceworker");
    // Past the invite gate.
    await worker.evaluate(() => chrome.storage.local.set({ "points:inviteUnlock": { code: "", result: "ok", at: 1 } }));
    const page = await context.newPage();
    await page.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);

    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Agree and continue" }).click();
    await page.getByRole("button", { name: "Create a wallet" }).click();
    await page.getByRole("button", { name: "Recovery phrase" }).click();
    await page.getByRole("button", { name: "Show words" }).click({ timeout: 30_000 });
    const words = await page.getByRole("listitem").locator("span:last-child").allTextContents();
    expect(new Set(words.map((word) => /^[a-z]{3,8}$/.test(word)))).toEqual(new Set([true]));
    expect(words).toHaveLength(24);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    await page.getByRole("button", { name: "I wrote them down" }).click();
    for (const [index, word] of words.entries()) await page.getByLabel(`Word ${index + 1} of 24`).fill(word);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Continue" }).click();

    await page.getByPlaceholder("At least 12 characters").fill(PASSWORD, { timeout: 30_000 });
    await page.getByPlaceholder("Re-enter your password").fill(PASSWORD);
    await page.getByRole("button", { name: "Continue" }).click();
    const stored = () => page.evaluate(async () => JSON.stringify([await chrome.storage.local.get(), await chrome.storage.session.get()]));
    await expect.poll(stored, { timeout: 30_000 }).toContain('"scheme":"standard-seeds"');
    for (const separator of [" ", '","']) expect(await stored()).not.toContain(words.slice(0, 3).join(separator));
  } finally {
    await context.close();
  }
});
