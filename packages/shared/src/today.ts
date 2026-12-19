import { z } from "zod";
import { taskDtoSchema } from "./tasks.js";

// `GET /today` response DTO shared by the API and the web app. The ranking
// itself is computed by `packages/core` on the server; the web only renders
// it. Like every DTO here, it deliberately has no `workspaceId`.

export const todayTierSchema = z.enum(["OVERDUE", "CRITICAL", "AT_RISK", "ON_TRACK"]);
export type TodayTier = z.infer<typeof todayTierSchema>;

// Machine-readable explanation codes from the engine; the UI translates them
// to Spanish copy.
export const todayReasonCodeSchema = z.enum([
  "OVERDUE",
  "NO_TIME_LEFT",
  "TIGHT_SCHEDULE",
  "HIGH_IMPORTANCE",
  "COMFORTABLE",
]);
export type TodayReasonCode = z.infer<typeof todayReasonCodeSchema>;

// Pressure is capped by the engine (`maxPressure`), so every number here is
// finite and JSON-serializable; the schema states that contract explicitly.
export const todayItemSchema = z.strictObject({
  task: taskDtoSchema,
  rank: z.number().int().min(1),
  tier: todayTierSchema,
  pressure: z.number().finite().min(0),
  noCapacity: z.boolean(),
  importanceWeight: z.number().finite().positive(),
  score: z.number().finite().min(0),
  availableMinutes: z.number().int().min(0),
  // Civil days from today to the due date in the workspace timezone;
  // negative when the task is already overdue.
  daysUntilDue: z.number().int(),
  reasons: z.array(todayReasonCodeSchema),
});

export type TodayItemDto = z.infer<typeof todayItemSchema>;

export const todayDtoSchema = z.strictObject({
  generatedAt: z.iso.datetime(),
  timezone: z.string().min(1),
  items: z.array(todayItemSchema),
});

export type TodayDto = z.infer<typeof todayDtoSchema>;
