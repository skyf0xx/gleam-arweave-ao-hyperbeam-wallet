import { Avatar, Style } from "@dicebear/core";
import gaze from "@dicebear/styles/gaze.json";
import { securityPhraseSeed } from "@gleam/core";

// Red is left out: a red face beside a security check reads as a warning.
export const SECURITY_PHRASE_ICON_COLORS = [
  "#8b12ff",
  "#73c9e8",
  "#ffe45c",
  "#28f02d",
  "#ff4fd8",
  "#4a5cff",
  "#2ee6c1",
  "#b8f23a",
  "#b98cff",
] as const;

const gazeStyle = new Style(gaze);

export function securityPhraseIconSvg(word: string): string {
  return new Avatar(gazeStyle, { seed: securityPhraseSeed(word), bodyColor: [...SECURITY_PHRASE_ICON_COLORS] }).toString();
}
