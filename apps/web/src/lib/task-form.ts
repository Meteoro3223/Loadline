import { createTaskSchema, updateTaskSchema } from "@loadline/shared";
import type { TaskDto } from "@loadline/shared";
import { COPY } from "../copy.js";
import { utcIsoToZonedLocalInput, zonedLocalInputToUtcIso } from "./format.js";

// Pure form-state -> API payload conversion and validation for the task form
// (P2-T8), kept out of the component so it is unit-testable. Validation runs
// the shared Zod schemas; messages shown to the user are Spanish.

export interface TaskFormState {
  title: string;
  description: string;
  courseId: string; // "" means no course
  type: TaskDto["type"];
  importance: TaskDto["importance"];
  dueAtLocal: string; // datetime-local value, wall time in workspace timezone
  estimateHours: string;
  estimateMinutes: string;
  remainingHours: string;
  remainingMinutes: string;
  status: TaskDto["status"];
}

export type TaskFormField = keyof TaskFormState;
export type TaskFormErrors = Partial<Record<TaskFormField, string>>;

export function emptyTaskFormState(): TaskFormState {
  return {
    title: "",
    description: "",
    courseId: "",
    type: "OTHER",
    importance: "MEDIUM",
    dueAtLocal: "",
    estimateHours: "1",
    estimateMinutes: "0",
    remainingHours: "0",
    remainingMinutes: "0",
    status: "TODO",
  };
}

export function taskToFormState(task: TaskDto, timeZone: string): TaskFormState {
  return {
    title: task.title,
    description: task.description ?? "",
    courseId: task.courseId ?? "",
    type: task.type,
    importance: task.importance,
    dueAtLocal: utcIsoToZonedLocalInput(task.dueAt, timeZone),
    estimateHours: String(Math.floor(task.estimatedMinutes / 60)),
    estimateMinutes: String(task.estimatedMinutes % 60),
    remainingHours: String(Math.floor(task.remainingMinutes / 60)),
    remainingMinutes: String(task.remainingMinutes % 60),
    status: task.status,
  };
}

function parseDuration(hours: string, minutes: string): number | null {
  if (!/^\d+$/.test(hours.trim()) || !/^\d+$/.test(minutes.trim())) {
    return null;
  }
  return Number(hours) * 60 + Number(minutes);
}

const FIELD_ERRORS: Record<string, { field: TaskFormField; message: string }> = {
  title: { field: "title", message: COPY.taskTitleError },
  description: { field: "description", message: COPY.taskDescriptionError },
  dueAt: { field: "dueAtLocal", message: COPY.taskDueAtError },
  estimatedMinutes: { field: "estimateHours", message: COPY.taskEstimateError },
  remainingMinutes: { field: "remainingHours", message: COPY.taskRemainingError },
};

export interface TaskFormResult {
  payload: Record<string, unknown> | null;
  errors: TaskFormErrors;
}

/**
 * Builds the create/update payload from form state and validates it with the
 * shared schema. On create, status and remaining minutes are not sent (the
 * server owns them); on edit both are included.
 */
export function buildTaskPayload(
  state: TaskFormState,
  timeZone: string,
  mode: "create" | "edit",
): TaskFormResult {
  const errors: TaskFormErrors = {};
  const dueAt = zonedLocalInputToUtcIso(state.dueAtLocal, timeZone);
  if (dueAt === null) {
    errors.dueAtLocal = COPY.taskDueAtError;
  }
  const estimatedMinutes = parseDuration(state.estimateHours, state.estimateMinutes);
  if (estimatedMinutes === null) {
    errors.estimateHours = COPY.taskEstimateError;
  }
  const remainingMinutes = parseDuration(state.remainingHours, state.remainingMinutes);
  if (mode === "edit" && remainingMinutes === null) {
    errors.remainingHours = COPY.taskRemainingError;
  }
  if (Object.keys(errors).length > 0 || dueAt === null || estimatedMinutes === null) {
    return { payload: null, errors };
  }

  const payload: Record<string, unknown> = {
    title: state.title,
    description: state.description.trim() === "" ? null : state.description,
    courseId: state.courseId === "" ? null : state.courseId,
    type: state.type,
    importance: state.importance,
    dueAt,
    estimatedMinutes,
  };
  if (mode === "edit") {
    payload["remainingMinutes"] = remainingMinutes;
    payload["status"] = state.status;
  }

  const schema = mode === "create" ? createTaskSchema : updateTaskSchema;
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      const mapped = FIELD_ERRORS[key];
      if (mapped !== undefined && errors[mapped.field] === undefined) {
        errors[mapped.field] = mapped.message;
      }
    }
    if (Object.keys(errors).length === 0) {
      errors.title = COPY.taskFieldError;
    }
    return { payload: null, errors };
  }
  return { payload: parsed.data as Record<string, unknown>, errors: {} };
}
