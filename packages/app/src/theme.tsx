import { createContext, useContext } from "react";
import type { RuntimePort, ThemePreference, ThemeSettings } from "@gleam/core";

export interface ThemeContextValue {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
}

// `App` drives its root `data-theme` from its own state. A toggle must go
// through `setTheme`. Writing only `documentElement` leaves the root on
// whatever theme it had at startup.
export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useSharedTheme(): ThemeContextValue | null {
  return useContext(ThemeContext);
}

export function themeAttribute(theme: ThemePreference): string | undefined {
  return theme === "light" ? undefined : theme;
}

export function applyDocumentTheme(theme: ThemePreference) {
  const value = themeAttribute(theme);
  if (value) document.documentElement.setAttribute("data-theme", value);
  else document.documentElement.removeAttribute("data-theme");
}

export async function loadStoredTheme(runtime: RuntimePort): Promise<ThemePreference> {
  try {
    const settings = await runtime.send<void, ThemeSettings>({ type: "getThemePreference", payload: undefined });
    return settings.theme;
  } catch {
    return "light";
  }
}

// A document that outlives a view keeps whatever theme attribute the last
// toggle set, and a dark ancestor's attribute matches too. Reset it from
// the stored preference instead of trusting what's already there.
export async function applyStoredTheme(runtime: RuntimePort, setTheme: (theme: ThemePreference) => void): Promise<void> {
  const stored = await loadStoredTheme(runtime);
  setTheme(stored);
  applyDocumentTheme(stored);
}

export function Sky() {
  return <div aria-hidden="true" data-testid="sky" className="gleam-sky" />;
}
