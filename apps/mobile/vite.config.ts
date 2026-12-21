import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { build, defineConfig, type Plugin } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// The page's CSP blocks Vite's HMR websocket. Dev server only.
const devCsp = {
  name: "gleam-dev-csp",
  apply: "serve" as const,
  transformIndexHtml: (html: string) => html.replace("connect-src https:", "connect-src https: ws://localhost:*"),
};

const PROVIDER_SCRIPT_ID = "virtual:gleam-provider-script";

/**
 * Builds `src/provider/index.ts` into one IIFE that native injects into dApp
 * pages. Android wraps it in a block, `if (window === window.top) { … }`.
 * An IIFE is still valid there.
 */
const providerScript: Plugin = {
  name: "gleam-provider-script",
  resolveId: (id) => (id === PROVIDER_SCRIPT_ID ? `\0${PROVIDER_SCRIPT_ID}` : null),
  async load(id) {
    if (id !== `\0${PROVIDER_SCRIPT_ID}`) return null;
    const entry = fileURLToPath(new URL("./src/provider/index.ts", import.meta.url));
    this.addWatchFile(entry);
    const result = await build({
      configFile: false,
      root: fileURLToPath(new URL(".", import.meta.url)),
      publicDir: false,
      logLevel: "warn",
      build: {
        write: false,
        minify: true,
        sourcemap: false,
        rolldownOptions: { input: entry, output: { format: "iife", codeSplitting: false } },
      },
    });
    const outputs = Array.isArray(result) ? result : [result];
    const chunks = outputs.flatMap((output) => ("output" in output ? output.output : [])).filter((file) => file.type === "chunk");
    if (chunks.length !== 1 || !chunks[0]) throw new Error("The provider script must build to exactly one chunk.");
    return `export default ${JSON.stringify(chunks[0].code)};`;
  },
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    devCsp,
    providerScript,
    // The Keystone UR registry subclasses `stream.Transform` at import time and uses `Buffer`.
    nodePolyfills({ include: ["stream", "events"] }),
  ],
  // Relative URLs keep the bundle loadable from any path.
  base: "./",
  build: { outDir: "dist", emptyOutDir: true },
  worker: { format: "es" },
});
