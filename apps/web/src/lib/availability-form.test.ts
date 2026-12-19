import { describe, expect, it } from "vitest";
import {
  applyMondayToWeekdays,
  availabilityToForm,
  buildAvailabilityPayload,
  dayTotalMinutes,
  defaultAvailabilityForm,
  isAvailabilityDirty,
  minutesToHoursMinutes,
  weeklyTotalMinutes,
} from "./availability-form.js";
import type { DayFormValue } from "./availability-form.js";

describe("minutesToHoursMinutes", () => {
  it("splits whole hours and remainders", () => {
    expect(minutesToHoursMinutes(0)).toEqual({ hours: 0, minutes: 0 });
    expect(minutesToHoursMinutes(45)).toEqual({ hours: 0, minutes: 45 });
    expect(minutesToHoursMinutes(180)).toEqual({ hours: 3, minutes: 0 });
    expect(minutesToHoursMinutes(95)).toEqual({ hours: 1, minutes: 35 });
    expect(minutesToHoursMinutes(1440)).toEqual({ hours: 24, minutes: 0 });
  });
});

describe("availabilityToForm / defaultAvailabilityForm", () => {
  it("orders Monday..Sunday and fills missing days with defaults", () => {
    const form = availabilityToForm([{ weekday: 7, minutes: 30 }]);
    expect(form.map((day) => day.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(form[0]).toEqual({ weekday: 1, hours: "3", minutes: "0" });
    expect(form[6]).toEqual({ weekday: 7, hours: "0", minutes: "30" });
  });

  it("defaults are Mon-Fri 3 h and weekend 2 h", () => {
    const form = defaultAvailabilityForm();
    expect(form.slice(0, 5).every((day) => day.hours === "3" && day.minutes === "0")).toBe(true);
    expect(form.slice(5).every((day) => day.hours === "2" && day.minutes === "0")).toBe(true);
    expect(weeklyTotalMinutes(form)).toBe(5 * 180 + 2 * 120);
  });
});

describe("dayTotalMinutes", () => {
  const day = (hours: string, minutes: string): DayFormValue => ({ weekday: 1, hours, minutes });

  it("converts valid input", () => {
    expect(dayTotalMinutes(day("2", "30"))).toEqual({ minutes: 150 });
    expect(dayTotalMinutes(day("0", "0"))).toEqual({ minutes: 0 });
    expect(dayTotalMinutes(day("24", "0"))).toEqual({ minutes: 1440 });
  });

  it("rejects empty, negative, fractional and non-numeric fields", () => {
    expect(dayTotalMinutes(day("", "30"))).toEqual({ error: "invalid" });
    expect(dayTotalMinutes(day("-1", "0"))).toEqual({ error: "invalid" });
    expect(dayTotalMinutes(day("1.5", "0"))).toEqual({ error: "invalid" });
    expect(dayTotalMinutes(day("a", "0"))).toEqual({ error: "invalid" });
  });

  it("rejects a minutes part over 59 and totals over a day", () => {
    expect(dayTotalMinutes(day("1", "60"))).toEqual({ error: "minutesRange" });
    expect(dayTotalMinutes(day("24", "1"))).toEqual({ error: "dayTooLong" });
    expect(dayTotalMinutes(day("25", "0"))).toEqual({ error: "dayTooLong" });
  });
});

describe("weeklyTotalMinutes", () => {
  it("is null while any day is invalid", () => {
    const form = defaultAvailabilityForm();
    form[2] = { weekday: 3, hours: "", minutes: "0" };
    expect(weeklyTotalMinutes(form)).toBeNull();
  });
});

describe("isAvailabilityDirty", () => {
  it("compares against the loaded days", () => {
    const loaded = defaultAvailabilityForm().map((day) => ({
      weekday: day.weekday,
      minutes: Number(day.hours) * 60 + Number(day.minutes),
    }));
    expect(isAvailabilityDirty(defaultAvailabilityForm(), loaded)).toBe(false);
    const edited = defaultAvailabilityForm();
    edited[0] = { weekday: 1, hours: "4", minutes: "0" };
    expect(isAvailabilityDirty(edited, loaded)).toBe(true);
  });
});

describe("applyMondayToWeekdays", () => {
  it("copies Monday onto Tuesday..Friday only", () => {
    const form = defaultAvailabilityForm();
    form[0] = { weekday: 1, hours: "5", minutes: "15" };
    const applied = applyMondayToWeekdays(form);
    expect(applied.slice(0, 5).every((day) => day.hours === "5" && day.minutes === "15")).toBe(
      true,
    );
    expect(applied[5]).toEqual({ weekday: 6, hours: "2", minutes: "0" });
    expect(applied[6]).toEqual({ weekday: 7, hours: "2", minutes: "0" });
  });
});

describe("buildAvailabilityPayload", () => {
  it("builds a schema-valid payload for the whole week", () => {
    const result = buildAvailabilityPayload(defaultAvailabilityForm());
    expect(result).toEqual({
      ok: true,
      payload: {
        days: [
          { weekday: 1, minutes: 180 },
          { weekday: 2, minutes: 180 },
          { weekday: 3, minutes: 180 },
          { weekday: 4, minutes: 180 },
          { weekday: 5, minutes: 180 },
          { weekday: 6, minutes: 120 },
          { weekday: 7, minutes: 120 },
        ],
      },
    });
  });

  it("reports errors by weekday and only for the bad days", () => {
    const form = defaultAvailabilityForm();
    form[1] = { weekday: 2, hours: "", minutes: "0" };
    form[5] = { weekday: 6, hours: "30", minutes: "0" };
    expect(buildAvailabilityPayload(form)).toEqual({
      ok: false,
      errors: { 2: "invalid", 6: "dayTooLong" },
    });
  });
});
