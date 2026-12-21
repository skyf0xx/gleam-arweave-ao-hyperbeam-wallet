import { readSecurityPhrase, type RuntimePort, type SecurityPhrase } from "@gleam/core";

export async function fetchSecurityPhrase(runtime: RuntimePort): Promise<SecurityPhrase | null> {
  return readSecurityPhrase(await runtime.send<void, unknown>({ type: "getSecurityPhrase", payload: undefined }));
}

export async function loadSecurityPhrase(runtime: RuntimePort): Promise<SecurityPhrase | null> {
  try {
    return await fetchSecurityPhrase(runtime);
  } catch {
    return null;
  }
}
