import type { InviteUnlock, WalletState } from "@gleam/core";
import { SITE_ORIGIN } from "@gleam/core/src/models/site-origin.ts";
import { isValidInviteCode } from "@gleam/core/src/points/index.ts";
import type { ParsedAttestation } from "@gleam/core/src/scan/attestation.ts";
import { decodeAttestationPayload } from "@gleam/core/src/scan/payload.ts";
import type { CallerContext } from "@gleam/messaging/src/caller.ts";
import { SITE_ATTEST_MESSAGE_TYPE, type SiteAttestResponse } from "@gleam/messaging/src/site-protocol.ts";
import type { Runtime } from "@gleam/runtime";

/** The subdomain the app claims for universal links and App Links. The main site must keep opening in the browser. */
export const POINTS_LINK_ORIGIN = "https://open.gleamwallet.app";

const MAX_LINK_LENGTH = 64 * 1024;

export type PointsLink = { kind: "invite"; code: string } | { kind: "attest"; attestation: ParsedAttestation };

/**
 * What became of a link:
 * - `dropped`: not a Points link, or a malformed one.
 * - `invite`: sent to the runtime. The install was already past the Founding gate. No screen changes.
 * - `gate`: sent to the runtime while the install was still behind the gate. The gate now has a new verdict to show.
 * - `attest`: sent to the approval sheet.
 * - `held`: the wallet is locked. The attestation waits for unlock.
 */
export type PointsLinkOutcome = "dropped" | "invite" | "gate" | "attest" | "held";

/** Anyone can write such a link. The origin, path and parameters must match exactly. */
export function parsePointsLink(url: unknown): PointsLink | null {
  if (typeof url !== "string" || url.length > MAX_LINK_LENGTH) return null;
  let link: URL;
  try {
    link = new URL(url);
  } catch {
    return null;
  }
  if (link.origin !== POINTS_LINK_ORIGIN || link.username !== "" || link.password !== "") return null;

  if (link.pathname === "/invite") {
    const keys = [...link.searchParams.keys()];
    if (link.hash !== "" || keys.length !== 1 || keys[0] !== "code") return null;
    const code = link.searchParams.get("code") ?? "";
    return isValidInviteCode(code) ? { kind: "invite", code } : null;
  }
  if (link.pathname === "/attest") {
    if (link.search !== "") return null;
    const decoded = decodeAttestationPayload(link.hash.slice(1));
    return decoded.ok ? { kind: "attest", attestation: decoded.attestation } : null;
  }
  return null;
}

/**
 * Only `open` builds these messages, and only for the two kinds `parsePointsLink`
 * returns. No other message gets the `site` tier in the app.
 */
const POINTS_SITE: CallerContext = { tier: "site", origin: SITE_ORIGIN };
const WALLET_UI: CallerContext = { tier: "extension" };

function isUnlocked(state: WalletState): boolean {
  return state.session !== null && state.session.unlockedWalletIds.length > 0;
}

/** Refusals before the sheet opens. Nothing else on screen explains why the link did nothing. */
const SILENT_REFUSALS: Readonly<Record<string, string | null>> = {
  no_wallet: null,
  unsupported_wallet: null,
  busy: "Gleam is already showing an attestation to sign. Finish or close it, then open the link again.",
};

function noticeFor(reply: unknown): string | null {
  const failure = reply as Partial<Extract<SiteAttestResponse, { ok: false }>> | null;
  if (failure?.ok !== false || typeof failure.code !== "string" || !Object.hasOwn(SILENT_REFUSALS, failure.code)) return null;
  return SILENT_REFUSALS[failure.code] ?? (typeof failure.error === "string" && failure.error !== "" ? failure.error : null);
}

export interface PointsLinks {
  open(url: unknown): Promise<PointsLinkOutcome>;
  stateSeen(state: WalletState): void;
}

/**
 * An invite is redeemed at once, locked or not. It needs only the device key.
 * An attestation waits in memory for an unlocked wallet. Only the latest one
 * is kept. If the app is killed, the user taps the link again. `notify` gets
 * the reason for an attestation refused before the sheet opened.
 */
export function createPointsLinks(runtime: Pick<Runtime, "dispatch" | "dispatchSite">, notify: (notice: string) => void = () => {}): PointsLinks {
  let held: ParsedAttestation | null = null;

  const attest = (attestation: ParsedAttestation) => {
    runtime
      .dispatchSite({ type: SITE_ATTEST_MESSAGE_TYPE, attestation }, POINTS_SITE)
      .then((reply) => {
        const notice = noticeFor(reply);
        if (notice !== null) notify(notice);
      })
      .catch((error: unknown) => console.error("Couldn't handle the attestation link.", error));
  };

  return {
    async open(url) {
      const link = parsePointsLink(url);
      if (!link) return "dropped";

      if (link.kind === "invite") {
        const before = (await runtime.dispatch("getPointsInviteUnlock", undefined, WALLET_UI)) as InviteUnlock | null;
        await runtime.dispatchSite({ type: "gleam-points:invite", code: link.code }, POINTS_SITE);
        return before?.result === "ok" ? "invite" : "gate";
      }

      const state = (await runtime.dispatch("getState", undefined, WALLET_UI)) as WalletState;
      if (state.wallets.length > 0 && !isUnlocked(state)) {
        held = link.attestation;
        return "held";
      }
      held = null;
      attest(link.attestation);
      return "attest";
    },
    stateSeen(state) {
      if (held === null) return;
      if (state.wallets.length === 0) {
        held = null;
        return;
      }
      if (!isUnlocked(state)) return;
      const attestation = held;
      held = null;
      attest(attestation);
    },
  };
}
