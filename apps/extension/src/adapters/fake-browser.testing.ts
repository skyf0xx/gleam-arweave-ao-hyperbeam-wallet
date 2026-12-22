import { fakeBrowser } from "wxt/testing/fake-browser";

// `@wxt-dev/browser` reads `globalThis.chrome` once, on load. Import this before any module that uses `browser`.
Object.assign(globalThis, { chrome: fakeBrowser });

export { fakeBrowser };
