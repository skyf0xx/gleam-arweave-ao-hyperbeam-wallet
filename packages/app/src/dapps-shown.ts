import { useSyncExternalStore } from "react";

/**
 * Whether the app lists the built-in dApps: the extension's globe and the
 * browser's dApps section. A per-device view preference, so plain
 * localStorage, where the extension's popup and side panel share it.
 */
const STORAGE_KEY = "gleam:dappsShown";

const listeners = new Set<() => void>();

function readShown(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

let shown = readShown();

export function setDappsShown(next: boolean): void {
  shown = next;
  try {
    if (next) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, "false");
  } catch {
    // Not persisting only means the next open lists them again.
  }
  notify();
}

function notify(): void {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY) return;
  shown = readShown();
  notify();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function useDappsShown(): boolean {
  return useSyncExternalStore(subscribe, () => shown, () => true);
}
