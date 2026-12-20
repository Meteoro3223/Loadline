import { useEffect, useState } from "react";
import { COPY } from "../copy.js";
import {
  applyTheme,
  initialTheme,
  nextTheme,
  readStoredTheme,
  resolveTheme,
  storeTheme,
  type Theme,
} from "../lib/theme.js";

// Header light/dark switch. Starts from the theme the inline script in
// index.html already applied (no flash), follows later system changes
// only while the user has not made a manual choice, and persists manual
// choices in localStorage.
export function ThemeToggle(): React.JSX.Element {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = (event: MediaQueryListEvent): void => {
      if (readStoredTheme(window.localStorage) === null) {
        setTheme(resolveTheme(null, event.matches));
      }
    };
    media.addEventListener("change", onSystemChange);
    return () => media.removeEventListener("change", onSystemChange);
  }, []);

  const toggle = (): void => {
    const next = nextTheme(theme);
    storeTheme(window.localStorage, next);
    setTheme(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === "dark" ? COPY.themeToLight : COPY.themeToDark}
      aria-pressed={theme === "dark"}
      className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-full border border-chip-line bg-surface text-muted hover:border-accent hover:text-accent-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {theme === "dark" ? (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        </svg>
      )}
    </button>
  );
}
