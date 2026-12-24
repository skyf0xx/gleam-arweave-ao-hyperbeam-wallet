import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const registerPlugin = vi.hoisted(() => vi.fn((name: string) => ({ name })));
vi.mock("@capacitor/core", () => ({ registerPlugin }));

import { DAPP_VIEW_EVENT, DAPP_VIEW_HANDLER, DappView, PAGE_ICON_MAX_BYTES } from "./index";

const SWIFT_DIR = resolve(__dirname, "../ios/Sources/DappViewPlugin");
const swift = readdirSync(SWIFT_DIR)
  .filter((file) => file.endsWith(".swift"))
  .map((file) => readFileSync(resolve(SWIFT_DIR, file), "utf8"))
  .join("\n");

const KOTLIN_DIR = resolve(__dirname, "../android/src/main/java/app/gleamwallet/dappview");
const kotlin = readdirSync(KOTLIN_DIR)
  .filter((file) => file.endsWith(".kt"))
  .map((file) => readFileSync(resolve(KOTLIN_DIR, file), "utf8"))
  .join("\n");

// The TypeScript API and the native code meet only through these strings,
// so a rename on either side would fail silently on a device.
describe("dApp view plugin", () => {
  it("registers under the native plugin's jsName", () => {
    expect(DappView).toEqual({ name: "DappView" });
    expect(swift).toContain('jsName = "DappView"');
    expect(kotlin).toContain('@CapacitorPlugin(name = "DappView")');
  });

  it("names the page channel and reply event the native code uses", () => {
    expect(swift).toContain(`handlerName = "${DAPP_VIEW_HANDLER}"`);
    expect(swift).toContain(`pageEvent = "${DAPP_VIEW_EVENT}"`);
    expect(kotlin).toContain(`HANDLER_NAME = "${DAPP_VIEW_HANDLER}"`);
    expect(kotlin).toContain(`PAGE_EVENT = "${DAPP_VIEW_EVENT}"`);
  });

  it("exposes every API method natively", () => {
    for (const method of ["open", "close", "goBack", "reload", "clearData", "postMessage", "pageIcon", "setFrame", "setHidden"]) {
      expect(swift).toContain(`CAPPluginMethod(name: "${method}"`);
      expect(kotlin).toMatch(new RegExp(`@PluginMethod\\s+fun ${method}\\(call: PluginCall\\)`));
    }
  });

  it("cuts only the link in the open-another-app prompt, never the app it names", () => {
    const prompt = kotlin.slice(kotlin.indexOf("private fun askToOpenElsewhere"), kotlin.indexOf(".setMessage("));
    const cut = prompt.indexOf(".take(119)");
    const named = prompt.indexOf("intent.`package`");
    expect(cut).toBeGreaterThan(-1);
    expect(named).toBeGreaterThan(cut);
    expect(prompt.slice(named)).not.toContain(".take(");
  });

  it("caps the native icon download at the size the API declares", () => {
    expect(PAGE_ICON_MAX_BYTES).toBe(65_536);
    expect(swift).toContain("maxBytes = 65_536");
    expect(kotlin).toContain("MAX_BYTES = 65_536");
  });

  it("emits the events the API declares", () => {
    for (const event of ["message", "navigation", "loadError"]) {
      expect(swift).toContain(`notifyListeners("${event}"`);
      expect(kotlin).toContain(`notifyListeners("${event}"`);
    }
  });

  it("names the committed page in the address bar, not a load still pending", () => {
    expect(swift).toMatch(/func emitNavigation\(\) \{[^}]*backForwardList\.currentItem\?\.url/);
    expect(kotlin).toMatch(/fun emitNavigation\(\) \{[^}]*val url = committedUrl \?: return/);
  });

  it("clears service workers and Cache Storage with the rest of site data on Android", () => {
    // WebStorage.deleteAllData() leaves service worker registrations and
    // Cache Storage behind; only deleteBrowsingData removes them.
    expect(kotlin).toContain("WebViewFeature.DELETE_BROWSING_DATA");
    expect(kotlin).toContain("WebStorageCompat.deleteBrowsingData(");
  });

  it("keeps a page's alert, confirm and prompt dialogs off the screen", () => {
    for (const handler of ["onJsAlert", "onJsConfirm", "onJsPrompt"]) {
      expect(kotlin).toMatch(new RegExp(`override fun ${handler}\\([^)]*\\): Boolean \\{\\s*result\\.cancel\\(\\)\\s*return true`));
    }
    expect(kotlin).toMatch(/override fun onJsBeforeUnload\([^)]*\): Boolean \{\s*result\.confirm\(\)\s*return true/);
    expect(swift).not.toMatch(/runJavaScript(Alert|Confirm|TextInput)Panel/);
  });
});
