import { describe, expect, it } from "vitest";
import { checkOverload } from "./overload.js";
import type { RankableTask, TaskStatus, WeeklyAvailability } from "./types.js";

/** PLAN fixture: 180 available minutes every day, Madrid timezone. */
const AVAILABILITY_180: WeeklyAvailability = {
  timezone: "Europe/Madrid",
  minutesByWeekday: { 1: 180, 2: 180, 3: 180, 4: 180, 5: 180, 6: 180, 7: 180 },
};

/** Monday 12 October 2026, 09:00 in Madrid (CEST, +2). */
const NOW = new Date("2026-10-12T07:00:00Z");

interface TaskInput {
  readonly id: string;
  /** ISO instant. Local due times in this file are 18:00 Europe/Madrid. */
  readonly dueAt: string;
  readonly remainingMinutes: number;
  readonly status?: TaskStatus;
}

function makeTask({ id, dueAt, remainingMinutes, status = "TODO" }: TaskInput): RankableTask {
  return { id, dueAt: new Date(dueAt), importance: "MEDIUM", remainingMinutes, status };
}

describe("checkOverload", () => {
  it("S9: detects the collective deficit each task hides on its own", () => {
    // A: 300 min due in 2 days (360 capacity, pressure 0.83 on its own).
    // B: 300 min due in 3 days (540 capacity, pressure 0.56 on its own).
    // Together: 600 demand against 540 capacity at B's deadline.
    const result = checkOverload(
      [
        makeTask({ id: "A", dueAt: "2026-10-14T16:00:00Z", remainingMinutes: 300 }),
        makeTask({ id: "B", dueAt: "2026-10-15T16:00:00Z", remainingMinutes: 300 }),
      ],
      AVAILABILITY_180,
      NOW,
    );

    expect(result).toEqual({
      feasible: false,
      deficitMinutes: 60,
      deadline: new Date("2026-10-15T16:00:00Z"),
      demandMinutes: 600,
      capacityMinutes: 540,
    });
  });

  it("reports a feasible week with the last evaluated point", () => {
    const result = checkOverload(
      [
        makeTask({ id: "A", dueAt: "2026-10-14T16:00:00Z", remainingMinutes: 300 }),
        makeTask({ id: "B", dueAt: "2026-10-19T16:00:00Z", remainingMinutes: 600 }),
      ],
      AVAILABILITY_180,
      NOW,
    );

    // Last deadline is 7 civil days out: 7 * 180 = 1260 capacity.
    expect(result).toEqual({
      feasible: true,
      deficitMinutes: 0,
      deadline: null,
      demandMinutes: 900,
      capacityMinutes: 1260,
    });
  });

  it("treats demand exactly equal to capacity as feasible", () => {
    const result = checkOverload(
      [makeTask({ id: "A", dueAt: "2026-10-14T16:00:00Z", remainingMinutes: 360 })],
      AVAILABILITY_180,
      NOW,
    );

    expect(result).toEqual({
      feasible: true,
      deficitMinutes: 0,
      deadline: null,
      demandMinutes: 360,
      capacityMinutes: 360,
    });
  });

  it("counts an overdue task against zero capacity", () => {
    const result = checkOverload(
      [makeTask({ id: "O", dueAt: "2026-10-11T16:00:00Z", remainingMinutes: 60 })],
      AVAILABILITY_180,
      NOW,
    );

    expect(result).toEqual({
      feasible: false,
      deficitMinutes: 60,
      deadline: new Date("2026-10-11T16:00:00Z"),
      demandMinutes: 60,
      capacityMinutes: 0,
    });
  });

  it("excludes DONE tasks from the demand", () => {
    const result = checkOverload(
      [
        makeTask({ id: "A", dueAt: "2026-10-14T16:00:00Z", remainingMinutes: 300 }),
        makeTask({
          id: "D",
          dueAt: "2026-10-14T16:00:00Z",
          remainingMinutes: 10_000,
          status: "DONE",
        }),
      ],
      AVAILABILITY_180,
      NOW,
    );

    expect(result.feasible).toBe(true);
    expect(result.demandMinutes).toBe(300);
  });

  it("is feasible with zero demand and capacity when nothing is pending", () => {
    expect(checkOverload([], AVAILABILITY_180, NOW)).toEqual({
      feasible: true,
      deficitMinutes: 0,
      deadline: null,
      demandMinutes: 0,
      capacityMinutes: 0,
    });
    expect(
      checkOverload(
        [
          makeTask({
            id: "D",
            dueAt: "2026-10-14T16:00:00Z",
            remainingMinutes: 300,
            status: "DONE",
          }),
        ],
        AVAILABILITY_180,
        NOW,
      ),
    ).toEqual({
      feasible: true,
      deficitMinutes: 0,
      deadline: null,
      demandMinutes: 0,
      capacityMinutes: 0,
    });
  });

  it("reports the worst deficit, not the first one", () => {
    // A: 400 demand vs 360 capacity -> deficit 40.
    // B: 800 demand vs 540 capacity -> deficit 260, the worst point.
    const result = checkOverload(
      [
        makeTask({ id: "A", dueAt: "2026-10-14T16:00:00Z", remainingMinutes: 400 }),
        makeTask({ id: "B", dueAt: "2026-10-15T16:00:00Z", remainingMinutes: 400 }),
      ],
      AVAILABILITY_180,
      NOW,
    );

    expect(result).toEqual({
      feasible: false,
      deficitMinutes: 260,
      deadline: new Date("2026-10-15T16:00:00Z"),
      demandMinutes: 800,
      capacityMinutes: 540,
    });
  });

  it("keeps the earliest deadline when deficits tie", () => {
    // A: 420 vs 360 -> deficit 60. B: 600 vs 540 -> deficit 60 again.
    const result = checkOverload(
      [
        makeTask({ id: "A", dueAt: "2026-10-14T16:00:00Z", remainingMinutes: 420 }),
        makeTask({ id: "B", dueAt: "2026-10-15T16:00:00Z", remainingMinutes: 180 }),
      ],
      AVAILABILITY_180,
      NOW,
    );

    expect(result.deficitMinutes).toBe(60);
    expect(result.deadline).toEqual(new Date("2026-10-14T16:00:00Z"));
    expect(result.demandMinutes).toBe(420);
    expect(result.capacityMinutes).toBe(360);
  });

  it("groups tasks sharing a deadline before comparing", () => {
    const result = checkOverload(
      [
        makeTask({ id: "B", dueAt: "2026-10-14T16:00:00Z", remainingMinutes: 200 }),
        makeTask({ id: "A", dueAt: "2026-10-14T16:00:00Z", remainingMinutes: 200 }),
      ],
      AVAILABILITY_180,
      NOW,
    );

    expect(result).toEqual({
      feasible: false,
      deficitMinutes: 40,
      deadline: new Date("2026-10-14T16:00:00Z"),
      demandMinutes: 400,
      capacityMinutes: 360,
    });
  });

  it("is deterministic, order-independent and does not mutate its input", () => {
    const tasks = [
      makeTask({ id: "B", dueAt: "2026-10-15T16:00:00Z", remainingMinutes: 300 }),
      makeTask({ id: "A", dueAt: "2026-10-14T16:00:00Z", remainingMinutes: 300 }),
    ];
    const snapshot = tasks.map((task) => ({ ...task, dueAt: task.dueAt.getTime() }));

    const first = checkOverload(tasks, AVAILABILITY_180, NOW);
    const second = checkOverload([...tasks].reverse(), AVAILABILITY_180, NOW);

    expect(first).toEqual(second);
    expect(tasks.map((task) => ({ ...task, dueAt: task.dueAt.getTime() }))).toEqual(snapshot);
    // The returned deadline is a copy: mutating it leaves the task untouched.
    first.deadline?.setTime(0);
    expect(tasks[0]?.dueAt.getTime()).toBe(snapshot[0]?.dueAt);
  });

  it("rejects duplicate ids, invalid dates and invalid timezones like rankTasks", () => {
    const task = makeTask({ id: "A", dueAt: "2026-10-14T16:00:00Z", remainingMinutes: 60 });

    expect(() => checkOverload([task, task], AVAILABILITY_180, NOW)).toThrowError(
      "Duplicate task id: A",
    );
    expect(() =>
      checkOverload([{ ...task, dueAt: new Date("not a date") }], AVAILABILITY_180, NOW),
    ).toThrowError(RangeError);
    expect(() => checkOverload([], AVAILABILITY_180, new Date("not a date"))).toThrowError(
      RangeError,
    );
    expect(() =>
      checkOverload([], { ...AVAILABILITY_180, timezone: "Not/AZone" }, NOW),
    ).toThrowError(RangeError);
    expect(() =>
      checkOverload([{ ...task, remainingMinutes: -1 }], AVAILABILITY_180, NOW),
    ).toThrowError(RangeError);
  });
});
