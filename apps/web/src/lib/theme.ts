// Light/dark theme selection. Default follows the operating system
// (prefers-color-scheme); a manual choice is stored and wins over the
// system. The inline script in index.html mirrors resolveTheme with the
// same storage key so the right palette applies before first paint.

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "loadline-theme";

export function resolveTheme(stored: string | null, systemPrefersDark: boolean): Theme {
  if (stored === "light" || stored === "dark") {
    return stored;
  }
  return systemPrefersDark ? "dark" : "light";
}

export function nextTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

export function readStoredTheme(storage: Pick<Storage, "getItem">): string | null {
  try {
    return storage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function storeTheme(storage: Pick<Storage, "setItem">, theme: Theme): void {
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private mode or blocked storage: the choice just will not persist.
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset["theme"] = theme;
}

export function initialTheme(): Theme {
  const applied = document.documentElement.dataset["theme"];
  if (applied === "light" || applied === "dark") {
    return applied;
  }
  return resolveTheme(
    readStoredTheme(window.localStorage),
    window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
}
