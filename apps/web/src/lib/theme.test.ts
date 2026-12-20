import { describe, expect, it } from "vitest";
import {
  nextTheme,
  readStoredTheme,
  resolveTheme,
  storeTheme,
  THEME_STORAGE_KEY,
} from "./theme.js";

describe("resolveTheme", () => {
  it("follows the system when there is no stored choice", () => {
    expect(resolveTheme(null, true)).toBe("dark");
    expect(resolveTheme(null, false)).toBe("light");
  });

  it("lets a stored manual choice win over the system", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("ignores unknown stored values", () => {
    expect(resolveTheme("sepia", true)).toBe("dark");
    expect(resolveTheme("", false)).toBe("light");
  });
});

describe("theme persistence", () => {
  it("stores and reads back the manual choice", () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string): string | null => data.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        data.set(key, value);
      },
    };
    storeTheme(storage, "dark");
    expect(data.get(THEME_STORAGE_KEY)).toBe("dark");
    expect(readStoredTheme(storage)).toBe("dark");
    expect(resolveTheme(readStoredTheme(storage), false)).toBe("dark");
  });

  it("survives blocked storage", () => {
    const storage = {
      getItem: (): string | null => {
        throw new Error("blocked");
      },
      setItem: (): void => {
        throw new Error("blocked");
      },
    };
    expect(readStoredTheme(storage)).toBeNull();
    expect(() => storeTheme(storage, "light")).not.toThrow();
  });
});

describe("nextTheme", () => {
  it("toggles both ways", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("light");
  });
});
