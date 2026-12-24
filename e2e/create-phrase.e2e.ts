import { chromium, expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * A new wallet's key is derived from its phrase in a Web Worker, and the
 * phrase is copied from a real selection; the unit tests stand in for both.
 * Here the built extension creates a wallet, the words are copied, and its
 * storage is then searched for them.
 */
const extensionPath = fileURLToPath(new URL("../apps/extension/.output/chrome-mv3", import.meta.url));
const PASSWORD = "correct horse battery staple 42";

/** The page scrolls when content is taller than the popup. */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

test("creates a wallet, copies its phrase cleanly and stores none of the words", async () => {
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
    await page.getByPlaceholder("At least 12 characters").fill(PASSWORD);
    await page.getByPlaceholder("Re-enter your password").fill(PASSWORD);
    await page.getByRole("button", { name: "Continue" }).click();

    const show = page.getByRole("button", { name: "Show recovery phrase" });
    await expect(show).toBeVisible({ timeout: 30_000 });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await show.click();
    const words = await page.getByRole("listitem").locator("span:last-child").allTextContents();
    expect(new Set(words.map((word) => /^[a-z]{3,8}$/.test(word)))).toEqual(new Set([true]));
    expect(words).toHaveLength(24);

    // One click selects every word. Pasting into a one-line field shows what a password manager would get.
    await page.getByText(words[4]!, { exact: true }).first().click();
    await page.keyboard.press("ControlOrMeta+C");
    await expect(page.getByRole("status")).toContainText("still on your clipboard");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.evaluate(() => document.body.appendChild(document.createElement("input")).focus());
    await page.keyboard.press("ControlOrMeta+V");
    const pasted = await page.evaluate(() => (document.activeElement as HTMLInputElement).value);
    expect(pasted).toBe(words.join(" "));

    const stored = () => page.evaluate(async () => JSON.stringify([await chrome.storage.local.get(), await chrome.storage.session.get()]));
    expect(await stored()).toContain('"scheme":"standard-seeds"');
    for (const separator of [" ", '","']) expect(await stored()).not.toContain(words.slice(0, 3).join(separator));
  } finally {
    await context.close();
  }
});
