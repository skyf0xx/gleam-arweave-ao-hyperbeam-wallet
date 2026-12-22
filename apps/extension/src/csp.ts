// `connect-src` allows whole schemes. Users add their own gateways and peers at runtime. `default-src` is unset. Remote images stay allowed.
// Serve builds only. Localhost http and ws origins let the dev server's live reload through.
export function extensionPagesCsp(command: "build" | "serve"): string {
  const connectSrc = command === "serve" ? "https: http://localhost:* ws://localhost:*" : "https:";
  return `script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'; connect-src ${connectSrc}`;
}
