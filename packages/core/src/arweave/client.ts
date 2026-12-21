import ArweaveImport from "arweave";

type ArweaveClass = typeof ArweaveImport;

/**
 * An older version of the arweave library shipped in a format where
 * importing its default export actually gave back a wrapper object
 * holding the real class, not the class itself. The current version
 * exports the class directly, but a future bundler or version change
 * could bring the wrapped shape back. This accepts either.
 */
export function resolveArweaveClass(mod: ArweaveClass | { default: ArweaveClass }): ArweaveClass {
  return "init" in mod ? mod : mod.default;
}

export const Arweave: ArweaveClass = resolveArweaveClass(ArweaveImport);
export type Arweave = InstanceType<ArweaveClass>;

/** The arweave-js library always uses the global fetch. There's no way to override it. */
export function clientForGateway(gatewayUrl: string): Arweave {
  const url = new URL(gatewayUrl);
  return Arweave.init({
    host: url.hostname,
    port: url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80,
    protocol: url.protocol.replace(":", ""),
  });
}
