import { checkOverload, civilDaysBetween, rankTasks } from "@loadline/core";
import type { Weekday, WeeklyAvailability } from "@loadline/core";
import { describe, expect, it } from "vitest";
import { buildDemoSeed } from "./demo-seed.js";
import type { DemoSeedData } from "./demo-seed.js";

const TIMEZONE = "Europe/Madrid";
// Monday 09:00 in Europe/Madrid.
const MONDAY = new Date("2030-01-07T08:00:00.000Z");

function weeklyAvailability(seed: DemoSeedData, timezone: string): WeeklyAvailability {
  const minutesByWeekday = {} as Record<Weekday, number>;
  for (const day of seed.availability) {
    minutesByWeekday[day.weekday as Weekday] = day.minutes;
  }
  return { minutesByWeekday, timezone };
}

function rankable(seed: DemoSeedData) {
  return seed.tasks.map((task, index) => ({
    id: `seed-${index}`,
    dueAt: task.dueAt,
    importance: task.importance,
    remainingMinutes: task.remainingMinutes,
    status: task.status,
  }));
}

describe("buildDemoSeed", () => {
  it("seeds three courses, seven tasks and the explicit default availability", () => {
    const seed = buildDemoSeed(MONDAY, TIMEZONE);

    expect(seed.courses.map((course) => course.name)).toEqual([
      "Cálculo",
      "Programación",
      "Historia",
    ]);
    expect(new Set(seed.courses.map((course) => course.color)).size).toBe(3);
    expect(seed.tasks).toHaveLength(7);
    expect(seed.availability).toEqual([
      { weekday: 1, minutes: 180 },
      { weekday: 2, minutes: 180 },
      { weekday: 3, minutes: 180 },
      { weekday: 4, minutes: 180 },
      { weekday: 5, minutes: 180 },
      { weekday: 6, minutes: 120 },
      { weekday: 7, minutes: 120 },
    ]);
    // Every task belongs to a seeded course and has work left to show.
    const courseKeys = new Set(seed.courses.map((course) => course.key));
    for (const task of seed.tasks) {
      expect(courseKeys.has(task.courseKey)).toBe(true);
      expect(task.remainingMinutes).toBeGreaterThan(0);
      expect(task.remainingMinutes).toBeLessThanOrEqual(task.estimatedMinutes);
    }
  });

  it("places deadlines on civil dates relative to today at 18:00 local time", () => {
    const seed = buildDemoSeed(MONDAY, TIMEZONE);

    expect(seed.tasks.map((task) => civilDaysBetween(TIMEZONE, MONDAY, task.dueAt))).toEqual([
      -1, 2, 4, 6, 8, 10, 14,
    ]);
    // January in Madrid is CET (UTC+1), so 18:00 local is 17:00 UTC.
    expect(seed.tasks[0]?.dueAt.toISOString()).toBe("2030-01-06T17:00:00.000Z");
    expect(seed.tasks[1]?.dueAt.toISOString()).toBe("2030-01-09T17:00:00.000Z");
  });

  it("is deterministic and shifts with `now`", () => {
    const first = buildDemoSeed(MONDAY, TIMEZONE);
    const second = buildDemoSeed(new Date(MONDAY.getTime()), TIMEZONE);
    expect(second).toEqual(first);

    const nextWeek = buildDemoSeed(new Date("2030-01-14T08:00:00.000Z"), TIMEZONE);
    expect(nextWeek.tasks[1]?.dueAt.toISOString()).toBe("2030-01-16T17:00:00.000Z");
  });

  it("keeps 18:00 wall time across DST transitions", () => {
    // Saturday before the 2026 spring forward: overdue task is still CET,
    // the +2 day task already falls in CEST.
    const spring = buildDemoSeed(new Date("2026-03-28T08:00:00.000Z"), TIMEZONE);
    expect(spring.tasks[0]?.dueAt.toISOString()).toBe("2026-03-27T17:00:00.000Z");
    expect(spring.tasks[1]?.dueAt.toISOString()).toBe("2026-03-30T16:00:00.000Z");

    // Saturday before the 2026 autumn fallback: the mirror image.
    const autumn = buildDemoSeed(new Date("2026-10-24T07:00:00.000Z"), TIMEZONE);
    expect(autumn.tasks[0]?.dueAt.toISOString()).toBe("2026-10-23T16:00:00.000Z");
    expect(autumn.tasks[1]?.dueAt.toISOString()).toBe("2026-10-26T17:00:00.000Z");
  });

  it("uses the workspace timezone to decide what today is", () => {
    // 04:30 UTC is still the previous evening in New York.
    const now = new Date("2030-01-07T04:30:00.000Z");
    const seed = buildDemoSeed(now, "America/New_York");

    expect(seed.tasks.map((task) => civilDaysBetween("America/New_York", now, task.dueAt))).toEqual(
      [-1, 2, 4, 6, 8, 10, 14],
    );
    // +2 civil days from 6 January at 18:00 EST (UTC-5).
    expect(seed.tasks[1]?.dueAt.toISOString()).toBe("2030-01-08T23:00:00.000Z");
  });

  it("shows overdue, critical, at-risk and on-track tiers plus overload on any weekday", () => {
    // 2030-01-07 is a Monday; walk the whole week at 09:00 Madrid time.
    for (let offset = 0; offset < 7; offset += 1) {
      const now = new Date(Date.UTC(2030, 0, 7 + offset, 8, 0, 0));
      const seed = buildDemoSeed(now, TIMEZONE);
      const availability = weeklyAvailability(seed, TIMEZONE);
      const ranked = rankTasks(rankable(seed), availability, now);
      const tierByTitle = new Map(
        ranked.map((entry) => [seed.tasks[Number(entry.taskId.slice(5))]?.title, entry.tier]),
      );

      expect(tierByTitle.get("Entregar el comentario de texto")).toBe("OVERDUE");
      expect(tierByTitle.get("Terminar la práctica de estructuras de datos")).toBe("CRITICAL");
      expect(tierByTitle.get("Preparar el examen de integrales")).toBe("AT_RISK");
      expect(tierByTitle.get("Repasar los apuntes de redes")).toBe("ON_TRACK");
      expect(tierByTitle.get("Hacer los ejercicios de límites")).toBe("ON_TRACK");
      expect(tierByTitle.get("Preparar la presentación del trabajo en grupo")).toBe("ON_TRACK");
      expect(tierByTitle.get("Leer el artículo sobre accesibilidad web")).toBe("ON_TRACK");

      const overload = checkOverload(rankable(seed), availability, now);
      expect(overload.feasible).toBe(false);
      // A few hours short: visible in the warning, not absurd.
      expect(overload.deficitMinutes).toBeGreaterThanOrEqual(120);
      expect(overload.deficitMinutes).toBeLessThanOrEqual(300);
    }
  });

  it("rejects an invalid now or timezone", () => {
    expect(() => buildDemoSeed(new Date("not a date"), TIMEZONE)).toThrow(RangeError);
    expect(() => buildDemoSeed(MONDAY, "Not/AZone")).toThrow(RangeError);
  });
});
