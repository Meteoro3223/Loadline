import { z } from "zod";

// Task DTOs and request schemas shared by the API (validation at the edge)
// and the web app (typed client). The DTO deliberately has no `workspaceId`:
// ownership is a server-side concern and never leaves the API.

export const TASK_TITLE_MAX_LENGTH = 200;
export const TASK_DESCRIPTION_MAX_LENGTH = 2000;
// Generous cap (about 69 days of minutes) so a typo cannot store absurd
// workloads, while no realistic estimate is rejected.
export const TASK_MINUTES_MAX = 100_000;

export const taskTypeSchema = z.enum(["ASSIGNMENT", "PROJECT", "EXAM", "STUDY", "OTHER"]);
export type TaskType = z.infer<typeof taskTypeSchema>;

export const taskImportanceSchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export type TaskImportance = z.infer<typeof taskImportanceSchema>;

export const taskStatusSchema = z.enum(["TODO", "IN_PROGRESS", "DONE"]);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

const taskTitleSchema = z.string().trim().min(1).max(TASK_TITLE_MAX_LENGTH);
const taskDescriptionSchema = z.string().trim().max(TASK_DESCRIPTION_MAX_LENGTH);
const taskMinutesSchema = z.number().int().min(0).max(TASK_MINUTES_MAX);

// Strict objects: unknown keys are rejected, so a client sending
// `workspaceId`, `status` on create or `completedAt` (server-owned fields)
// gets a validation error instead of silently having them ignored. New tasks
// always start as TODO; `remainingMinutes` defaults to the estimate in the
// service when omitted.
export const createTaskSchema = z.strictObject({
  title: taskTitleSchema,
  description: taskDescriptionSchema.nullish(),
  courseId: z.uuid().nullish(),
  type: taskTypeSchema.default("OTHER"),
  importance: taskImportanceSchema.default("MEDIUM"),
  dueAt: z.iso.datetime(),
  estimatedMinutes: taskMinutesSchema,
  remainingMinutes: taskMinutesSchema.optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

// Partial update with at least one field. `courseId` and `description` are
// nullable so they can be cleared. Status transitions (completing, reopening)
// carry side effects owned by the service; the client only states intent.
export const updateTaskSchema = z
  .strictObject({
    title: taskTitleSchema.optional(),
    description: taskDescriptionSchema.nullable().optional(),
    courseId: z.uuid().nullable().optional(),
    type: taskTypeSchema.optional(),
    importance: taskImportanceSchema.optional(),
    dueAt: z.iso.datetime().optional(),
    estimatedMinutes: taskMinutesSchema.optional(),
    remainingMinutes: taskMinutesSchema.optional(),
    status: taskStatusSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "at least one field must be provided",
  });

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

// `GET /tasks` filters by status and/or course and sorts by due date unless
// `sort=createdAt` is requested.
export const listTasksQuerySchema = z.strictObject({
  status: taskStatusSchema.optional(),
  courseId: z.uuid().optional(),
  sort: z.enum(["dueAt", "createdAt"]).default("dueAt"),
});

export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export const taskIdParamsSchema = z.strictObject({
  id: z.uuid(),
});

export type TaskIdParams = z.infer<typeof taskIdParamsSchema>;

export const taskDtoSchema = z.strictObject({
  id: z.uuid(),
  courseId: z.uuid().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  type: taskTypeSchema,
  importance: taskImportanceSchema,
  dueAt: z.iso.datetime(),
  estimatedMinutes: z.number().int().min(0),
  remainingMinutes: z.number().int().min(0),
  // Real time logged against the task (P4-T5): closed study segments only,
  // so a session still running does not move the figure until it pauses or
  // stops. Defaults to 0 so payloads from before P4-T5 still parse.
  workedMinutes: z.number().int().min(0).default(0),
  status: taskStatusSchema,
  completedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export type TaskDto = z.infer<typeof taskDtoSchema>;
