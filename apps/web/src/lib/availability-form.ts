import {
  AVAILABILITY_MINUTES_MAX,
  AVAILABILITY_WEEKDAYS,
  DEFAULT_AVAILABILITY_MINUTES,
  updateAvailabilitySchema,
} from "@loadline/shared";
import type { AvailabilityDayDto, UpdateAvailabilityInput } from "@loadline/shared";

// Pure form logic for the availability screen: the API speaks integer
// minutes per ISO weekday, the form speaks hours + minutes as strings so a
// field can be emptied while typing. Validation finishes with the shared
// Zod schema, the same one the API enforces.

export type Weekday = AvailabilityDayDto["weekday"];

export interface DayFormValue {
  weekday: Weekday;
  hours: string;
  minutes: string;
}

export type AvailabilityFormValue = readonly DayFormValue[];

/** Why a day is invalid; the page translates the code to Spanish copy. */
export type DayErrorCode = "invalid" | "minutesRange" | "dayTooLong";

export type DayErrors = Partial<Record<Weekday, DayErrorCode>>;

export type AvailabilityPayloadResult =
  { ok: true; payload: UpdateAvailabilityInput } | { ok: false; errors: DayErrors };

/** 180 -> { hours: 3, minutes: 0 }; 95 -> { hours: 1, minutes: 35 }. */
export function minutesToHoursMinutes(totalMinutes: number): { hours: number; minutes: number } {
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

function dayToForm(day: AvailabilityDayDto): DayFormValue {
  const { hours, minutes } = minutesToHoursMinutes(day.minutes);
  return { weekday: day.weekday, hours: String(hours), minutes: String(minutes) };
}

/** DTO days (any order) -> form rows ordered Monday..Sunday. */
export function availabilityToForm(days: readonly AvailabilityDayDto[]): DayFormValue[] {
  const byWeekday = new Map(days.map((day) => [day.weekday, day]));
  return AVAILABILITY_WEEKDAYS.map((weekday) => {
    const day = byWeekday.get(weekday);
    return dayToForm(day ?? { weekday, minutes: DEFAULT_AVAILABILITY_MINUTES[weekday] });
  });
}

/** Form rows with the PLAN defaults: Mon-Fri 3 h, weekend 2 h. */
export function defaultAvailabilityForm(): DayFormValue[] {
  return AVAILABILITY_WEEKDAYS.map((weekday) =>
    dayToForm({ weekday, minutes: DEFAULT_AVAILABILITY_MINUTES[weekday] }),
  );
}

// A field is valid only as a non-negative integer; empty is invalid rather
// than silently zero, so clearing a field cannot save a surprise 0.
function parseField(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) {
    return null;
  }
  return Number(value.trim());
}

/** Total minutes for one form row, or the reason it cannot be computed. */
export function dayTotalMinutes(day: DayFormValue): { minutes: number } | { error: DayErrorCode } {
  const hours = parseField(day.hours);
  const minutes = parseField(day.minutes);
  if (hours === null || minutes === null) {
    return { error: "invalid" };
  }
  if (minutes > 59) {
    return { error: "minutesRange" };
  }
  const total = hours * 60 + minutes;
  if (total > AVAILABILITY_MINUTES_MAX) {
    return { error: "dayTooLong" };
  }
  return { minutes: total };
}

/** Weekly total for display; null while any day is invalid. */
export function weeklyTotalMinutes(form: AvailabilityFormValue): number | null {
  let total = 0;
  for (const day of form) {
    const result = dayTotalMinutes(day);
    if ("error" in result) {
      return null;
    }
    total += result.minutes;
  }
  return total;
}

/** True when the form differs from the loaded availability. */
export function isAvailabilityDirty(
  form: AvailabilityFormValue,
  loaded: readonly AvailabilityDayDto[],
): boolean {
  const loadedForm = availabilityToForm(loaded);
  return form.some((day, index) => {
    const other = loadedForm[index];
    return other === undefined || day.hours !== other.hours || day.minutes !== other.minutes;
  });
}

/** Copy Monday's value onto Tuesday..Friday, leaving the weekend alone. */
export function applyMondayToWeekdays(form: AvailabilityFormValue): DayFormValue[] {
  const monday = form.find((day) => day.weekday === 1);
  if (monday === undefined) {
    return [...form];
  }
  return form.map((day) =>
    day.weekday >= 2 && day.weekday <= 5
      ? { ...day, hours: monday.hours, minutes: monday.minutes }
      : day,
  );
}

/**
 * Form -> PUT payload. Per-day problems are reported by weekday; the shared
 * schema runs last so the client can never send what the API would reject.
 */
export function buildAvailabilityPayload(form: AvailabilityFormValue): AvailabilityPayloadResult {
  const errors: DayErrors = {};
  const days: AvailabilityDayDto[] = [];
  for (const day of form) {
    const result = dayTotalMinutes(day);
    if ("error" in result) {
      errors[day.weekday] = result.error;
    } else {
      days.push({ weekday: day.weekday, minutes: result.minutes });
    }
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  const parsed = updateAvailabilitySchema.safeParse({ days });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const index = issue.path[1];
      const day = typeof index === "number" ? days[index] : undefined;
      if (day !== undefined) {
        errors[day.weekday] = "invalid";
      }
    }
    return { ok: false, errors };
  }
  return { ok: true, payload: parsed.data };
}
