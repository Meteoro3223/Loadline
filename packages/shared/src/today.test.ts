import { describe, expect, it } from "vitest";
import { todayDtoSchema, todayItemSchema, todayOverloadSchema } from "./today.js";

const TASK = {
  id: "00000000-0000-4000-8000-000000000001",
  courseId: null,
  title: "Entregar práctica",
  description: null,
  type: "ASSIGNMENT",
  importance: "HIGH",
  dueAt: "2030-01-09T17:00:00.000Z",
  estimatedMinutes: 500,
  remainingMinutes: 500,
  workedMinutes: 60,
  status: "TODO",
  completedAt: null,
  createdAt: "2030-01-07T08:00:00.000Z",
};

const ITEM = {
  task: TASK,
  rank: 1,
  tier: "CRITICAL",
  pressure: 1.3888888888888888,
  noCapacity: false,
  importanceWeight: 2,
  score: 2.7777777777777777,
  availableMinutes: 360,
  daysUntilDue: 2,
  reasons: ["TIGHT_SCHEDULE", "HIGH_IMPORTANCE"],
};

const OVERLOAD = {
  feasible: false,
  deficitMinutes: 60,
  deadline: "2030-01-10T17:00:00.000Z",
  demandMinutes: 600,
  capacityMinutes: 540,
};

const FEASIBLE = {
  feasible: true,
  deficitMinutes: 0,
  deadline: null,
  demandMinutes: 0,
  capacityMinutes: 0,
};

describe("todayDtoSchema", () => {
  it("accepts a ranked response and an empty one", () => {
    const dto = {
      generatedAt: "2030-01-07T08:00:00.000Z",
      timezone: "Europe/Madrid",
      overload: OVERLOAD,
      items: [ITEM],
    };

    expect(todayDtoSchema.parse(dto)).toEqual(dto);
    expect(todayDtoSchema.parse({ ...dto, overload: FEASIBLE, items: [] }).items).toEqual([]);
  });

  it("accepts a negative daysUntilDue for overdue tasks", () => {
    const item = { ...ITEM, tier: "OVERDUE", daysUntilDue: -3, reasons: ["OVERDUE"] };

    expect(todayItemSchema.parse(item).daysUntilDue).toBe(-3);
  });

  it.each([
    ["a rank below 1", { ...ITEM, rank: 0 }],
    ["a fractional rank", { ...ITEM, rank: 1.5 }],
    ["an unknown tier", { ...ITEM, tier: "URGENT" }],
    ["negative pressure", { ...ITEM, pressure: -0.1 }],
    ["infinite pressure", { ...ITEM, pressure: Number.POSITIVE_INFINITY }],
    ["NaN score", { ...ITEM, score: Number.NaN }],
    ["a zero importance weight", { ...ITEM, importanceWeight: 0 }],
    ["negative available minutes", { ...ITEM, availableMinutes: -1 }],
    ["fractional available minutes", { ...ITEM, availableMinutes: 90.5 }],
    ["fractional daysUntilDue", { ...ITEM, daysUntilDue: 1.5 }],
    ["an unknown reason code", { ...ITEM, reasons: ["BECAUSE"] }],
    ["an unknown field", { ...ITEM, surprise: true }],
    [
      "a workspaceId inside the task",
      { ...ITEM, task: { ...TASK, workspaceId: "00000000-0000-4000-8000-000000000002" } },
    ],
  ])("rejects %s", (_label, item) => {
    expect(todayItemSchema.safeParse(item).success).toBe(false);
  });

  it.each([
    [
      "a non-ISO generatedAt",
      { generatedAt: "hoy", timezone: "Europe/Madrid", overload: FEASIBLE, items: [] },
    ],
    [
      "an empty timezone",
      { generatedAt: "2030-01-07T08:00:00.000Z", timezone: "", overload: FEASIBLE, items: [] },
    ],
    [
      "a client-supplied workspaceId",
      {
        generatedAt: "2030-01-07T08:00:00.000Z",
        timezone: "Europe/Madrid",
        overload: FEASIBLE,
        items: [],
        workspaceId: "00000000-0000-4000-8000-000000000002",
      },
    ],
  ])("rejects %s", (_label, dto) => {
    expect(todayDtoSchema.safeParse(dto).success).toBe(false);
  });
});

describe("todayOverloadSchema", () => {
  it("accepts an infeasible and a feasible verdict", () => {
    expect(todayOverloadSchema.parse(OVERLOAD)).toEqual(OVERLOAD);
    expect(todayOverloadSchema.parse(FEASIBLE)).toEqual(FEASIBLE);
  });

  it.each([
    ["a negative deficit", { ...OVERLOAD, deficitMinutes: -1 }],
    ["a fractional deficit", { ...OVERLOAD, deficitMinutes: 1.5 }],
    ["a non-ISO deadline", { ...OVERLOAD, deadline: "mañana" }],
    ["negative demand", { ...OVERLOAD, demandMinutes: -60 }],
    ["fractional capacity", { ...OVERLOAD, capacityMinutes: 540.5 }],
    ["an unknown field", { ...OVERLOAD, taskId: "x" }],
    [
      "a missing feasible flag",
      { deficitMinutes: 0, deadline: null, demandMinutes: 0, capacityMinutes: 0 },
    ],
  ])("rejects %s", (_label, overload) => {
    expect(todayOverloadSchema.safeParse(overload).success).toBe(false);
  });

  it("rejects a today response without the overload verdict", () => {
    expect(
      todayDtoSchema.safeParse({
        generatedAt: "2030-01-07T08:00:00.000Z",
        timezone: "Europe/Madrid",
        items: [],
      }).success,
    ).toBe(false);
  });
});
