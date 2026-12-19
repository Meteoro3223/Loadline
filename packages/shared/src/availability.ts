import type { Weekday } from "@loadline/core";
import { z } from "zod";

// Weekly availability DTOs and request schemas shared by the API (validation
// at the edge) and the web app (typed client). The DTO deliberately has no
// `workspaceId`: ownership is a server-side concern and never leaves the API.

export const AVAILABILITY_WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export const AVAILABILITY_MINUTES_MAX = 1440;

// Defaults for a new workspace (PLAN section 5): three hours on weekdays,
// two at the weekend. Days without a stored row fall back to these values;
// reading availability never persists them.
export const DEFAULT_AVAILABILITY_MINUTES: Readonly<Record<Weekday, number>> = {
  1: 180,
  2: 180,
  3: 180,
  4: 180,
  5: 180,
  6: 120,
  7: 120,
};

// ISO weekday: 1 = Monday ... 7 = Sunday.
const weekdaySchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);

const minutesSchema = z.int().min(0).max(AVAILABILITY_MINUTES_MAX);

// Strict objects: unknown keys are rejected, so a client sending
// `workspaceId` (or any other server-owned field) gets a validation error
// instead of silently having it ignored.
export const availabilityDaySchema = z.strictObject({
  weekday: weekdaySchema,
  minutes: minutesSchema,
});

export type AvailabilityDayDto = z.infer<typeof availabilityDaySchema>;

// Exactly seven entries with no duplicated weekday can only mean the whole
// week is covered, because every weekday is already constrained to 1..7.
const availabilityDaysSchema = z
  .array(availabilityDaySchema)
  .length(7)
  .refine((days) => new Set(days.map((day) => day.weekday)).size === 7, {
    message: "days must cover each weekday 1..7 exactly once",
  });

// `PUT /availability` replaces the whole week in one request; there is no
// partial update, so the stored week is never a mix of two edits.
export const updateAvailabilitySchema = z.strictObject({
  days: availabilityDaysSchema,
});

export type UpdateAvailabilityInput = z.infer<typeof updateAvailabilitySchema>;

export const availabilityDtoSchema = z.strictObject({
  days: availabilityDaysSchema,
});

export type AvailabilityDto = z.infer<typeof availabilityDtoSchema>;
