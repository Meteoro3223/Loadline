import { z } from "zod";
import { taskDtoSchema } from "./tasks.js";

// Study-session DTOs and request schemas shared by the API and the web app
// (P4-T1..T3). A session is a clean record of work segments on one task;
// how the client presents it (free-running timer, target block, Pomodoro
// cycles) is a client concern and is deliberately not modelled here (D17).

export const sessionStatusSchema = z.enum(["ACTIVE", "PAUSED", "COMPLETED"]);
export type SessionStatus = z.infer<typeof sessionStatusSchema>;

// A manual entry cannot claim more than a day of work; longer stretches are
// almost certainly a typo and would poison estimated-vs-real history.
export const SESSION_MANUAL_MINUTES_MAX = 1440;

const remainingMinutesSchema = z.number().int().min(0).max(100_000);

// `POST /tasks/:taskId/sessions/start` takes no body. Pause/resume neither.
// Stop accepts an optional confirmed/corrected remaining time; when omitted
// the API applies its proposal (remaining minus worked, floored at zero).
export const stopSessionSchema = z.strictObject({
  remainingMinutes: remainingMinutesSchema.optional(),
});
export type StopSessionInput = z.infer<typeof stopSessionSchema>;

export const manualSessionSchema = z.strictObject({
  minutes: z.number().int().min(1).max(SESSION_MANUAL_MINUTES_MAX),
  remainingMinutes: remainingMinutesSchema.optional(),
});
export type ManualSessionInput = z.infer<typeof manualSessionSchema>;

export const taskSessionParamsSchema = z.strictObject({
  taskId: z.uuid(),
});
export type TaskSessionParams = z.infer<typeof taskSessionParamsSchema>;

export const sessionIdParamsSchema = z.strictObject({
  sessionId: z.uuid(),
});
export type SessionIdParams = z.infer<typeof sessionIdParamsSchema>;

export const sessionSegmentDtoSchema = z.strictObject({
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
});
export type SessionSegmentDto = z.infer<typeof sessionSegmentDtoSchema>;

// `workedMinutes` is the sum of closed segments plus, while ACTIVE, the open
// segment up to the moment the API answered, in whole minutes. `taskTitle`
// lets the client label a running timer without a second request. No
// `workspaceId`: ownership never leaves the API.
export const sessionDtoSchema = z.strictObject({
  id: z.uuid(),
  taskId: z.uuid(),
  taskTitle: z.string(),
  status: sessionStatusSchema,
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  workedMinutes: z.number().int().min(0),
  segments: z.array(sessionSegmentDtoSchema),
});
export type SessionDto = z.infer<typeof sessionDtoSchema>;

export const sessionResponseSchema = z.strictObject({ session: sessionDtoSchema });
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

export const activeSessionResponseSchema = z.strictObject({
  session: sessionDtoSchema.nullable(),
});
export type ActiveSessionResponse = z.infer<typeof activeSessionResponseSchema>;

export const sessionListResponseSchema = z.strictObject({
  sessions: z.array(sessionDtoSchema),
});
export type SessionListResponse = z.infer<typeof sessionListResponseSchema>;

// Stop/manual return the closed session and the task with its remaining time
// already updated, so the client never recomputes the proposal.
export const sessionWithTaskResponseSchema = z.strictObject({
  session: sessionDtoSchema,
  task: taskDtoSchema,
});
export type SessionWithTaskResponse = z.infer<typeof sessionWithTaskResponseSchema>;
