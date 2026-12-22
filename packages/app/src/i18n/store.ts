import { useSyncExternalStore } from "react";
import { LANGUAGES, type Language } from "./define";

export type LanguagePreference = "system" | Language;

const STORAGE_KEY = "gleam:language";

const listeners = new Set<() => void>();

function isLanguage(value: unknown): value is Language {
  return LANGUAGES.some((language) => language.code === value);
}

export function matchLanguage(tag: string | undefined): Language {
  if (!tag) return "en";
  const lower = tag.toLowerCase();
  const base = lower.split(/[-_]/)[0];
  if (base === "zh") {
    return /hant|[-_](tw|hk|mo)\b/.test(lower) ? "zh-TW" : "zh-CN";
  }
  if (base === "pt") return "pt-BR";
  // `in` is the legacy code Android still reports for Indonesian.
  if (base === "in") return "id";
  return LANGUAGES.find((language) => language.code === base)?.code ?? "en";
}

function systemLanguage(): Language {
  const tags = typeof navigator === "undefined" ? [] : (navigator.languages?.length ? navigator.languages : [navigator.language]);
  for (const tag of tags) {
    const match = matchLanguage(tag);
    if (match !== "en" || tag.toLowerCase().startsWith("en")) return match;
  }
  return "en";
}

function readPreference(): LanguagePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isLanguage(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

let preference: LanguagePreference = readPreference();

export function resolveLanguage(pref: LanguagePreference): Language {
  return pref === "system" ? systemLanguage() : pref;
}

export function getLanguagePreference(): LanguagePreference {
  return preference;
}

export function getLanguage(): Language {
  return resolveLanguage(preference);
}

export function setLanguagePreference(next: LanguagePreference): void {
  preference = next;
  try {
    if (next === "system") window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Not persisting only means the next open follows the device language.
  }
  notify();
}

function notify(): void {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY) return;
  preference = readPreference();
  notify();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener("storage", onStorage);
    window.addEventListener("languagechange", notify);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("languagechange", notify);
  };
}

export function useLanguagePreference(): LanguagePreference {
  return useSyncExternalStore(subscribe, getLanguagePreference, () => "system");
}

export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, getLanguage, () => "en");
}
