import { describe, expect, it } from "vitest";
import {
  availabilityDtoSchema,
  DEFAULT_AVAILABILITY_MINUTES,
  updateAvailabilitySchema,
} from "./availability.js";

function week(minutes: readonly number[]): { weekday: number; minutes: number }[] {
  return minutes.map((value, index) => ({ weekday: index + 1, minutes: value }));
}

describe("DEFAULT_AVAILABILITY_MINUTES", () => {
  it("is 180 minutes Monday to Friday and 120 at the weekend", () => {
    expect(DEFAULT_AVAILABILITY_MINUTES).toEqual({
      1: 180,
      2: 180,
      3: 180,
      4: 180,
      5: 180,
      6: 120,
      7: 120,
    });
  });
});

describe("updateAvailabilitySchema", () => {
  it("accepts a full week, including the 0 and 1440 bounds", () => {
    const input = { days: week([0, 60, 120, 180, 240, 300, 1440]) };

    expect(updateAvailabilitySchema.parse(input)).toEqual(input);
  });

  it("accepts the days in any order", () => {
    const days = week([10, 20, 30, 40, 50, 60, 70]).reverse();

    expect(updateAvailabilitySchema.parse({ days })).toEqual({ days });
  });

  it.each([
    [
      "a duplicated weekday",
      { days: [...week([60, 60, 60, 60, 60, 60]), { weekday: 6, minutes: 60 }] },
    ],
    ["a missing day", { days: week([60, 60, 60, 60, 60, 60]) }],
    [
      "eight entries",
      { days: [...week([60, 60, 60, 60, 60, 60, 60]), { weekday: 1, minutes: 60 }] },
    ],
    ["negative minutes", { days: week([-1, 60, 60, 60, 60, 60, 60]) }],
    ["minutes over a day", { days: week([1441, 60, 60, 60, 60, 60, 60]) }],
    ["fractional minutes", { days: week([90.5, 60, 60, 60, 60, 60, 60]) }],
    [
      "weekday 0",
      {
        days: [
          { weekday: 0, minutes: 60 },
          ...week([60, 60, 60, 60, 60, 60]).map((day) => ({ ...day, weekday: day.weekday + 1 })),
        ],
      },
    ],
    ["weekday 8", { days: [...week([60, 60, 60, 60, 60, 60]), { weekday: 8, minutes: 60 }] }],
    ["an unknown field", { days: week([60, 60, 60, 60, 60, 60, 60]), surprise: true }],
    [
      "a client-supplied workspaceId",
      {
        days: week([60, 60, 60, 60, 60, 60, 60]),
        workspaceId: "00000000-0000-4000-8000-000000000000",
      },
    ],
    [
      "an unknown field inside a day",
      {
        days: [
          { weekday: 1, minutes: 60, label: "lunes" },
          ...week([60, 60, 60, 60, 60, 60])
            .slice(0, 6)
            .map((day, index) => ({ weekday: index + 2, minutes: day.minutes })),
        ],
      },
    ],
  ])("rejects %s", (_label, input) => {
    expect(updateAvailabilitySchema.safeParse(input).success).toBe(false);
  });
});

describe("availabilityDtoSchema", () => {
  it("accepts a full week and rejects a partial one", () => {
    expect(
      availabilityDtoSchema.safeParse({ days: week([180, 180, 180, 180, 180, 120, 120]) }).success,
    ).toBe(true);
    expect(availabilityDtoSchema.safeParse({ days: week([180]) }).success).toBe(false);
  });
});
