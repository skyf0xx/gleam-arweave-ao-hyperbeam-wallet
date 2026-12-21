import type { TokenBalance } from "@gleam/core";
import { DEFAULT_AO_TOKEN, DEFAULT_AR_TOKEN } from "@gleam/ui";

export type RowVisibility = Record<string, "hidden" | "shown">;

const ROW_VISIBILITY_KEY_PREFIX = "gleam:tokenVisibility:";

export function readRowVisibility(address: string): RowVisibility {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(`${ROW_VISIBILITY_KEY_PREFIX}${address}`) ?? "{}");
    if (typeof parsed !== "object" || parsed === null) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, "hidden" | "shown"] => entry[1] === "hidden" || entry[1] === "shown"),
    );
  } catch {
    return {};
  }
}

export function writeRowVisibility(address: string, visibility: RowVisibility): void {
  try {
    window.localStorage.setItem(`${ROW_VISIBILITY_KEY_PREFIX}${address}`, JSON.stringify(visibility));
  } catch {
    // Not persisting only means the next open shows the default rows.
  }
}

// Anyone can send a wallet a token with a lookalike logo. A discovered
// token shows its letters instead, until the user taps Show on its row.
// That choice is the user vouching for it.
export function shownTokenLogo(token: TokenBalance, visibility: RowVisibility, showLogos: boolean): string | undefined {
  if (!showLogos) return undefined;
  if (token.source === "discovered" && visibility[token.processId] !== "shown") return undefined;
  return token.logoUrl ?? undefined;
}

// AR and AO carry no logo on their balance rows. Their logos come from the defaults instead.
export function sendTokenLogo(token: TokenBalance | null, visibility: RowVisibility, showLogos: boolean): string | undefined {
  if (!showLogos) return undefined;
  if (token === null) return DEFAULT_AR_TOKEN.logoUrl;
  if (token.processId === DEFAULT_AO_TOKEN.processId) return DEFAULT_AO_TOKEN.logoUrl;
  return shownTokenLogo(token, visibility, true);
}

export function isTokenHidden(token: TokenBalance, visibility: RowVisibility): boolean {
  const choice = visibility[token.processId];
  return choice === "hidden" || (choice !== "shown" && token.source === "discovered");
}
