import { browser } from "wxt/browser";

// Chrome's default is TRUSTED_CONTEXTS. Setting it here makes any wider access to content scripts visible.
export async function restrictSessionStorageToTrustedContexts(): Promise<void> {
  try {
    await browser.storage.session.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  } catch {
    console.error("Couldn't pin session storage to trusted contexts.");
  }
}
