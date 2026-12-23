import { describe, expect, it } from "vitest";
import { wholeMinutesFromSeconds } from "./worked-time.js";

describe("wholeMinutesFromSeconds", () => {
  it("floors summed segment seconds to whole minutes", () => {
    expect(wholeMinutesFromSeconds(0)).toBe(0);
    expect(wholeMinutesFromSeconds(59)).toBe(0);
    expect(wholeMinutesFromSeconds(60)).toBe(1);
    expect(wholeMinutesFromSeconds(119.9)).toBe(1);
    expect(wholeMinutesFromSeconds(50 * 60)).toBe(50);
  });

  it("never goes negative", () => {
    expect(wholeMinutesFromSeconds(-120)).toBe(0);
  });
});
