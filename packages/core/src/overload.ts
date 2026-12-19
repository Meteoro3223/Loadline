import { availableMinutes, civilDaysBetween } from "./availability.js";
import { assertUniqueIds } from "./rank.js";
import type { RankableTask, WeeklyAvailability } from "./types.js";

/**
 * Result of the cumulative-load feasibility check (PLAN section 7, brought
 * forward to P2-T10 as detection only; the EDF allocation stays in phase 5).
 *
 * When the load is infeasible, every field describes the worst deficit found
 * (the largest; the earliest deadline wins ties). When it is feasible,
 * `deficitMinutes` is `0`, `deadline` is `null`, and `demandMinutes` /
 * `capacityMinutes` describe the last deadline evaluated (`0` / `0` when
 * there is nothing pending).
 */
export interface OverloadCheck {
  readonly feasible: boolean;
  readonly deficitMinutes: number;
  readonly deadline: Date | null;
  readonly demandMinutes: number;
  readonly capacityMinutes: number;
}

/**
 * Detects collective overload: tasks that each fit on their own can still
 * overload the calendar together (scenario S9).
 *
 * Pending tasks are ordered by deadline and, at each deadline `d`, the
 * accumulated remaining minutes of every task due at or before `d` (demand)
 * are compared with the capacity available until `d`
 * ({@link availableMinutes}). Demand above capacity at any deadline means the
 * set cannot all be finished in time, however the work is split, because
 * every task can start now and be split into blocks.
 *
 * Pure and deterministic: `now` is a parameter and neither the input array
 * nor its tasks are mutated; the returned `deadline` is a copy. Throws a
 * `RangeError` naming a duplicated task id, an invalid date or an invalid
 * timezone, even when there is nothing to check, mirroring `rankTasks`.
 */
export function checkOverload(
  tasks: readonly RankableTask[],
  availability: WeeklyAvailability,
  now: Date,
): OverloadCheck {
  // Validate the timezone and `now` up front, even if nothing is pending.
  civilDaysBetween(availability.timezone, now, now);
  assertUniqueIds(tasks);

  const pending = tasks.filter((task) => task.status !== "DONE");
  for (const task of pending) {
    assertNonNegativeInteger("remainingMinutes", task.remainingMinutes);
    // Names an invalid deadline before the sort compares it.
    civilDaysBetween(availability.timezone, now, task.dueAt);
  }
  pending.sort(compareByDeadline);

  let demandMinutes = 0;
  let capacityMinutes = 0;
  let worst: OverloadCheck | null = null;

  // Evaluate once per distinct deadline: tasks sharing a deadline share its
  // capacity, so only the group's total demand can be the worst point.
  let index = 0;
  while (index < pending.length) {
    const deadline = pending[index]?.dueAt;
    if (deadline === undefined) {
      break;
    }
    while (index < pending.length && pending[index]?.dueAt.getTime() === deadline.getTime()) {
      demandMinutes += pending[index]?.remainingMinutes ?? 0;
      index += 1;
    }
    capacityMinutes = availableMinutes(availability, now, deadline);
    assertNonNegativeInteger("availableMinutes", capacityMinutes);

    if (demandMinutes > capacityMinutes) {
      const deficitMinutes = demandMinutes - capacityMinutes;
      // Strictly greater keeps the earliest deadline when deficits tie.
      if (worst === null || deficitMinutes > worst.deficitMinutes) {
        worst = {
          feasible: false,
          deficitMinutes,
          deadline: new Date(deadline.getTime()),
          demandMinutes,
          capacityMinutes,
        };
      }
    }
  }

  return (
    worst ?? { feasible: true, deficitMinutes: 0, deadline: null, demandMinutes, capacityMinutes }
  );
}

/** Deadline ascending, then `id` ascending (ordinal, not locale-aware). */
function compareByDeadline(a: RankableTask, b: RankableTask): number {
  const byDueAt = a.dueAt.getTime() - b.dueAt.getTime();
  if (byDueAt !== 0) {
    return byDueAt;
  }
  if (a.id === b.id) {
    return 0;
  }
  return a.id < b.id ? -1 : 1;
}

/** Throws a `RangeError` naming the argument unless `value` is an integer >= 0. */
function assertNonNegativeInteger(argument: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${argument} must be a non-negative integer (got ${value})`);
  }
}
