import { z } from "zod";

// Course DTOs and request schemas shared by the API (validation at the edge)
// and the web app (typed client). The DTO deliberately has no `workspaceId`:
// ownership is a server-side concern and never leaves the API.

export const COURSE_NAME_MAX_LENGTH = 120;
export const COURSE_CODE_MAX_LENGTH = 32;

// UI colours are stored as `#rrggbb` hex strings so the web app can drop the
// value straight into a style without sanitising it first.
export const courseColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "color must be a #rrggbb hex value");

export const DEFAULT_COURSE_COLOR = "#64748b";

const courseNameSchema = z.string().trim().min(1).max(COURSE_NAME_MAX_LENGTH);
const courseCodeSchema = z.string().trim().min(1).max(COURSE_CODE_MAX_LENGTH);

// Strict objects: unknown keys are rejected, so a client sending
// `workspaceId` (or any other server-owned field) gets a validation error
// instead of silently having it ignored.
export const createCourseSchema = z.strictObject({
  name: courseNameSchema,
  code: courseCodeSchema.nullish(),
  color: courseColorSchema.default(DEFAULT_COURSE_COLOR),
});

export type CreateCourseInput = z.infer<typeof createCourseSchema>;

// Archiving is a PATCH with `archived: true`; unarchiving is `archived: false`.
// The server owns the `archivedAt` timestamp, the client only states intent.
export const updateCourseSchema = z
  .strictObject({
    name: courseNameSchema.optional(),
    code: courseCodeSchema.nullable().optional(),
    color: courseColorSchema.optional(),
    archived: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "at least one field must be provided",
  });

export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;

// `GET /courses` lists active courses by default. `?archived=true` lists only
// archived ones and `?archived=all` lists everything.
export const listCoursesQuerySchema = z.strictObject({
  archived: z.enum(["true", "false", "all"]).default("false"),
});

export type ListCoursesQuery = z.infer<typeof listCoursesQuerySchema>;

export const courseIdParamsSchema = z.strictObject({
  id: z.uuid(),
});

export type CourseIdParams = z.infer<typeof courseIdParamsSchema>;

export const courseDtoSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  code: z.string().nullable(),
  color: z.string(),
  archivedAt: z.iso.datetime().nullable(),
  // Estimated vs. real totals across the course's tasks (P4-T5), same
  // closed-segments rule as the task DTO. Default 0 for older payloads.
  estimatedMinutes: z.number().int().min(0).default(0),
  workedMinutes: z.number().int().min(0).default(0),
});

export type CourseDto = z.infer<typeof courseDtoSchema>;
