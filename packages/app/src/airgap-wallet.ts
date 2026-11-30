import { useEffect, useState } from "react";
import { isAirgapWallet, type HardwareDevice, type WalletMethod } from "@gleam/core";

/** A wallet summary, or a device signing request, whose `device` is null for a keyfile wallet. */
interface AirgapCandidate {
  method: WalletMethod;
  device?: HardwareDevice | null;
  publicKey: string;
}

/**
 * Whether `wallet` is a phone in Airgap mode, for labels only.
 * `undefined` until the check (one SHA-256) resolves, so a caller can hold
 * a label back instead of calling the phone a Keystone for a frame.
 */
export function useIsAirgapWallet(wallet: AirgapCandidate | null | undefined): boolean | undefined {
  const method = wallet?.method;
  const xfp = wallet?.device?.kind === "keystone" ? wallet.device.xfp : undefined;
  const publicKey = wallet?.publicKey;
  const [result, setResult] = useState<{ key: string; airgap: boolean }>();
  const key = `${method}:${xfp}:${publicKey}`;

  useEffect(() => {
    if (method !== "keystone" || xfp === undefined || publicKey === undefined) return;
    let current = true;
    void isAirgapWallet({ method, device: { kind: "keystone", xfp }, publicKey }).then((airgap) => {
      if (current) setResult({ key, airgap });
    });
    return () => {
      current = false;
    };
  }, [key, method, xfp, publicKey]);

  if (method !== "keystone" || xfp === undefined || publicKey === undefined) return false;
  return result?.key === key ? result.airgap : undefined;
}
