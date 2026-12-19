import { describe, expect, it } from "vitest";
import {
  formatDueDate,
  formatDuration,
  utcIsoToZonedLocalInput,
  zonedLocalInputToUtcIso,
} from "./format.js";

describe("formatDuration", () => {
  it.each([
    [0, "0 min"],
    [45, "45 min"],
    [60, "1 h"],
    [90, "1 h 30 min"],
    [1500, "25 h"],
  ])("formats %i minutes as %s", (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });
});

describe("zoned datetime conversion (Europe/Madrid)", () => {
  it("converts a winter wall time to UTC (CET, UTC+1)", () => {
    expect(zonedLocalInputToUtcIso("2030-01-07T09:00", "Europe/Madrid")).toBe(
      "2030-01-07T08:00:00.000Z",
    );
  });

  it("converts a summer wall time to UTC (CEST, UTC+2)", () => {
    expect(zonedLocalInputToUtcIso("2030-07-07T09:00", "Europe/Madrid")).toBe(
      "2030-07-07T07:00:00.000Z",
    );
  });

  it("round-trips through the datetime-local value", () => {
    const iso = "2030-07-07T07:30:00.000Z";
    const local = utcIsoToZonedLocalInput(iso, "Europe/Madrid");
    expect(local).toBe("2030-07-07T09:30");
    expect(zonedLocalInputToUtcIso(local, "Europe/Madrid")).toBe(iso);
  });

  it("rejects empty or malformed input", () => {
    expect(zonedLocalInputToUtcIso("", "Europe/Madrid")).toBeNull();
    expect(zonedLocalInputToUtcIso("07/01/2030", "Europe/Madrid")).toBeNull();
  });
});

describe("formatDueDate", () => {
  it("renders the instant in the workspace timezone", () => {
    const rendered = formatDueDate("2030-01-07T08:00:00.000Z", "Europe/Madrid");
    expect(rendered).toContain("2030");
    expect(rendered).toContain("09:00");
  });
});
