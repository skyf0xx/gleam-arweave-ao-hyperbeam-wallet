import { isPlainRecord } from "./guards";
import { SITE_URL } from "./site-origin";

/**
 * The Terms of Use version this build asks people to accept. A release
 * whose terms change materially bumps it, and every device asks again.
 */
export const TERMS_VERSION = 1;

/** What a device stores when someone agrees. */
export interface TermsAcceptance {
  version: number;
  acceptedAt: number;
}

export function isValidTermsAcceptance(value: unknown): value is TermsAcceptance {
  return isPlainRecord(value) && Number.isInteger(value.version) && Number.isFinite(value.acceptedAt);
}

/** The site's terms page. The version labels which text the link was for. */
export function termsUrl(): string {
  const url = new URL("terms.html", SITE_URL);
  url.searchParams.set("v", String(TERMS_VERSION));
  return url.toString();
}

export const PRIVACY_URL = new URL("privacy.html", SITE_URL).toString();
