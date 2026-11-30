import { isValidTermsAcceptance, TERMS_VERSION, type StoragePort, type TermsAcceptance } from "@gleam/core";

/** Per install, kept out of the cloud backup so each device asks for itself. A wallet reset leaves it. */
export const TERMS_ACCEPTANCE_KEY = "local:termsAcceptance";

export interface TermsHandlerDeps {
  storage: StoragePort;
  now?: () => number;
}

export class TermsHandler {
  private readonly now: () => number;

  constructor(private readonly deps: TermsHandlerDeps) {
    this.now = deps.now ?? Date.now;
  }

  async isAccepted(): Promise<boolean> {
    const stored = await this.deps.storage.get<unknown>(TERMS_ACCEPTANCE_KEY);
    return isValidTermsAcceptance(stored) && stored.version >= TERMS_VERSION;
  }

  async accept(): Promise<void> {
    const acceptance: TermsAcceptance = { version: TERMS_VERSION, acceptedAt: this.now() };
    // eslint-disable-next-line gleam/no-storage-read-modify-write -- a whole new record, not derived from the read
    await this.deps.storage.set(TERMS_ACCEPTANCE_KEY, acceptance);
  }
}
