import { lazy, Suspense, type ComponentProps, type ComponentType } from "react";
import type { AirgapSignerPort } from "@gleam/app/src/app-platform/types.ts";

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

export const airgapSigner: AirgapSignerPort = {
  RequestScanner: deferred(async () => (await keystone()).createAirgapRequestScanner()),
  PairingQr: deferred(async () => (await keystone()).AirgapPairingQr),
  SignatureQr: deferred(async () => (await keystone()).AirgapSignatureQr),
};
