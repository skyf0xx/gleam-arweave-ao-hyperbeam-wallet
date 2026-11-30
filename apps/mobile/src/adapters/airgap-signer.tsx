import { lazy, Suspense, type ComponentProps, type ComponentType } from "react";
import type { AirgapSignerPort } from "@gleam/app/src/app-platform/types.ts";

// The QR libraries load when an Airgap mode screen first opens, so they
// stay out of the bundle every launch parses.
const keystone = () => import("@gleam/keystone");

function deferred<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  const Lazy = lazy(async () => ({ default: await load() }));
  return function Deferred(props: P) {
    return (
      <Suspense fallback={null}>
        <Lazy {...(props as ComponentProps<typeof Lazy>)} />
      </Suspense>
    );
  };
}

/**
 * Scans through `getUserMedia` in the app's own WebView, as the Keystone
 * screens do: an animated request needs every camera frame.
 */
export const airgapSigner: AirgapSignerPort = {
  RequestScanner: deferred(async () => (await keystone()).createAirgapRequestScanner()),
  PairingQr: deferred(async () => (await keystone()).AirgapPairingQr),
  SignatureQr: deferred(async () => (await keystone()).AirgapSignatureQr),
};
