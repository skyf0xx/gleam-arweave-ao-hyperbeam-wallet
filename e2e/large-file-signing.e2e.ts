import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readDataItemFields, verifyDataItemSignature } from "../packages/core/src/arweave/data-item";

/**
 * A site signs a 20 MB file. The page keeps the bytes and sends their hash
 * over the content script and the background's messaging, whose size limits
 * and structured clones only the real browser has.
 */
const extensionPath = fileURLToPath(new URL("../apps/extension/.output/chrome-mv3", import.meta.url));
const FILE_BYTES = 20 * 1024 * 1024;

interface SiteWallet {
  connect: (permissions: string[]) => Promise<void>;
  signDataItem: (item: { data: Uint8Array; tags: Array<{ name: string; value: string }> }) => Promise<ArrayBuffer>;
}

/** Runs what opens an approval, then presses its button in the approval window. */
async function approve(context: BrowserContext, button: string, start: () => Promise<unknown>, check?: (approval: Page) => Promise<void>) {
  const result = start();
  const open = () => context.pages().find((page) => page.url().includes("/approval.html"));
  await expect.poll(() => open() !== undefined).toBe(true);
  const approval = open()!;
  await check?.(approval);
  // Clicks don't count until the screen has been up for a moment.
  await expect(approval.locator('[data-input-armed="true"]')).toBeVisible();
  await approval.getByRole("button", { name: button, exact: true }).click();
  const value = await result;
  await expect.poll(open).toBeUndefined();
  return value;
}

test("a site signs a 20 MB file, and the approval says its contents are too large", async () => {
  if (!existsSync(extensionPath)) throw new Error(`No build at ${extensionPath}; run \`pnpm wxt:build\` first.`);
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  try {
    await context.route(/^https:/, (route) =>
      new URL(route.request().url()).host === "files.example"
        ? route.fulfill({ body: "<html></html>", contentType: "text/html" })
        : route.abort(),
    );
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const setup = await context.newPage();
    await setup.goto(`chrome-extension://${new URL(worker.url()).host}/passkey.html?mode=setup`);
    const wallet = await setup.evaluate(
      () =>
        new Promise<{ publicKey: string }>((resolve, reject) =>
          chrome.runtime.sendMessage(
            { id: 1, type: "createWallet", data: { name: "Main", password: "correct horse battery staple 42" }, timestamp: Date.now() },
            (reply) => (reply?.err ? reject(new Error(reply.err.message)) : resolve(reply?.res as { publicKey: string })),
          ),
        ),
    );

    const site = await context.newPage();
    await site.goto("https://files.example/");
    await expect.poll(() => site.evaluate(() => typeof (window as { arweaveWallet?: unknown }).arweaveWallet)).toBe("object");
    await approve(context, "Grant", () =>
      site.evaluate(() => (window as unknown as { arweaveWallet: SiteWallet }).arweaveWallet.connect(["ACCESS_ADDRESS", "SIGN_TRANSACTION"])),
    );

    const signed = await approve(
      context,
      "Sign message",
      () =>
        site.evaluate(async (size) => {
          const data = Uint8Array.from({ length: size }, (_, index) => index % 251);
          const raw = await (window as unknown as { arweaveWallet: SiteWallet }).arweaveWallet.signDataItem({
            data,
            tags: [{ name: "Content-Type", value: "video/mp4" }],
          });
          const item = new Uint8Array(raw);
          return { bytes: item.byteLength, head: [...item.slice(0, item.byteLength - size)] };
        }, FILE_BYTES),
      async (approval) => {
        await expect(approval.getByText("File contents are too large to display.")).toBeVisible();
        await expect(approval.getByText("video/mp4")).toBeVisible();
      },
    );

    const { bytes, head } = signed as { bytes: number; head: number[] };
    const item = new Uint8Array(bytes);
    item.set(head);
    item.set(Uint8Array.from({ length: FILE_BYTES }, (_, index) => index % 251), head.length);
    const sha256 = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");
    expect(sha256(readDataItemFields(item).data)).toBe(sha256(item.subarray(head.length)));
    expect(await verifyDataItemSignature(item, item.slice(2, 514), wallet.publicKey)).toBe(true);
  } finally {
    await context.close();
  }
});
