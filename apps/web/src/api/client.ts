import {
  availabilityDtoSchema,
  courseDtoSchema,
  demoResetResponseSchema,
  taskDtoSchema,
  todayDtoSchema,
  workspaceExportSchema,
} from "@loadline/shared";
import type {
  AvailabilityDto,
  CourseDto,
  createCourseSchema,
  DemoResetResponseDto,
  createTaskSchema,
  listCoursesQuerySchema,
  listTasksQuerySchema,
  TaskDto,
  TodayDto,
  updateAvailabilitySchema,
  updateCourseSchema,
  updateTaskSchema,
} from "@loadline/shared";
import { z } from "zod";
import { filenameFromContentDisposition } from "../lib/download.js";
import type { StudySession } from "../lib/session-timer.js";

// Typed API client (P2-T7). Every response is parsed with the shared Zod
// schemas, so a contract drift between api and web fails loudly here instead
// of leaking malformed data into components. The API is the source of truth:
// this client never recomputes rankings or plans.

const API_BASE = "/api/v1";

// Request payload types use the schemas' input side, so fields with defaults
// (course colour, task type/importance, list filters) may be omitted.
export type CreateCourseRequest = z.input<typeof createCourseSchema>;
export type UpdateCourseRequest = z.input<typeof updateCourseSchema>;
export type ListCoursesRequest = z.input<typeof listCoursesQuerySchema>;
export type CreateTaskRequest = z.input<typeof createTaskSchema>;
export type UpdateTaskRequest = z.input<typeof updateTaskSchema>;
export type ListTasksRequest = z.input<typeof listTasksQuerySchema>;
export type UpdateAvailabilityRequest = z.input<typeof updateAvailabilitySchema>;

export const healthSchema = z.strictObject({
  status: z.enum(["ok", "degraded"]),
  db: z.string(),
});
export type HealthDto = z.infer<typeof healthSchema>;

export const workspaceSchema = z.strictObject({
  workspace: z.strictObject({
    timezone: z.string(),
  }),
});
export type WorkspaceDto = z.infer<typeof workspaceSchema>;

// Common API error envelope: { error: { code, message, details? } }.
const errorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  // Non-2xx statuses whose body is still data, not the error envelope
  // (health answers 503 with a degraded payload).
  dataStatuses?: readonly number[];
}

function buildQuery(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      search.set(key, value);
    }
  }
  const query = search.toString();
  return query === "" ? "" : `?${query}`;
}

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  init: RequestInit & RequestOptions = {},
): Promise<T> {
  const { signal, dataStatuses, ...rest } = init;
  const response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    signal,
    // The anonymous workspace session cookie must travel with every call.
    credentials: "same-origin",
    headers: {
      ...(rest.body === undefined ? {} : { "content-type": "application/json" }),
      ...rest.headers,
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok && !(dataStatuses ?? []).includes(response.status)) {
    const envelope = errorEnvelopeSchema.safeParse(payload);
    if (envelope.success) {
      const { code, message, details } = envelope.data.error;
      throw new ApiClientError(response.status, code, message, details);
    }
    throw new ApiClientError(
      response.status,
      "HTTP_ERROR",
      `Request failed with status ${response.status}`,
    );
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiClientError(
      response.status,
      "INVALID_RESPONSE",
      "The API response did not match the expected schema",
      parsed.error.issues,
    );
  }
  return parsed.data;
}

function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

// Study sessions (P4-T4). The session DTO is not in @loadline/shared yet
// (the API lands in a parallel branch), so the contract is declared here.
// Objects are intentionally not strict: additive server fields must not
// break the timer. The active-session payload carries the task title for
// the fixed bar; both spellings are accepted and normalised.
const sessionSegmentSchema = z.object({
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
});

const studySessionSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  status: z.enum(["ACTIVE", "PAUSED", "COMPLETED"]),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  workedMinutes: z.number().int().min(0),
  segments: z.array(sessionSegmentSchema).default([]),
});

export type StudySessionDto = StudySession;

export interface ActiveSessionDto {
  session: StudySessionDto;
  taskTitle: string | null;
}

const sessionResponseSchema = z.object({ session: studySessionSchema });
const stopSessionResponseSchema = z.object({
  session: studySessionSchema,
  task: taskDtoSchema,
});
const manualSessionResponseSchema = z.object({
  session: studySessionSchema,
  task: taskDtoSchema.optional(),
});
const activeSessionResponseSchema = z.object({
  session: studySessionSchema
    .extend({
      taskTitle: z.string().optional(),
      title: z.string().optional(),
    })
    .nullable(),
});
const sessionListSchema = z.object({ sessions: z.array(studySessionSchema) });

export interface StopSessionRequest {
  remainingMinutes?: number;
}

export interface ManualSessionRequest {
  minutes: number;
  remainingMinutes?: number;
}

export interface StopSessionResult {
  session: StudySessionDto;
  task: TaskDto;
}

const courseListSchema = z.strictObject({ courses: z.array(courseDtoSchema) });
const courseResponseSchema = z.strictObject({ course: courseDtoSchema });
const taskListSchema = z.strictObject({ tasks: z.array(taskDtoSchema) });
const taskResponseSchema = z.strictObject({ task: taskDtoSchema });
const noContentSchema = z.undefined();

export const api = {
  // Health answers 503 with a degraded payload (not the error envelope) when
  // the database is down, so both statuses are parsed as data here.
  health(options: RequestOptions = {}): Promise<HealthDto> {
    return request("/health", healthSchema, {
      signal: options.signal,
      dataStatuses: [503],
    });
  },

  // Bootstraps (or resolves) the anonymous workspace session cookie.
  // The API route is POST /workspace/session; it returns only the timezone,
  // never the workspace id.
  getWorkspace(options: RequestOptions = {}): Promise<WorkspaceDto> {
    return request("/workspace/session", workspaceSchema, {
      method: "POST",
      signal: options.signal,
    });
  },

  async listCourses(
    query: ListCoursesRequest = {},
    options: RequestOptions = {},
  ): Promise<CourseDto[]> {
    const { courses } = await request(
      `/courses${buildQuery({ archived: query.archived })}`,
      courseListSchema,
      { signal: options.signal },
    );
    return courses;
  },

  async createCourse(input: CreateCourseRequest, options: RequestOptions = {}): Promise<CourseDto> {
    const { course } = await request("/courses", courseResponseSchema, {
      method: "POST",
      body: jsonBody(input),
      signal: options.signal,
    });
    return course;
  },

  async updateCourse(
    id: string,
    input: UpdateCourseRequest,
    options: RequestOptions = {},
  ): Promise<CourseDto> {
    const { course } = await request(`/courses/${id}`, courseResponseSchema, {
      method: "PATCH",
      body: jsonBody(input),
      signal: options.signal,
    });
    return course;
  },

  deleteCourse(id: string, options: RequestOptions = {}): Promise<void> {
    return request(`/courses/${id}`, noContentSchema, {
      method: "DELETE",
      signal: options.signal,
    });
  },

  async listTasks(query: ListTasksRequest = {}, options: RequestOptions = {}): Promise<TaskDto[]> {
    const { tasks } = await request(
      `/tasks${buildQuery({ status: query.status, courseId: query.courseId, sort: query.sort })}`,
      taskListSchema,
      { signal: options.signal },
    );
    return tasks;
  },

  async getTask(id: string, options: RequestOptions = {}): Promise<TaskDto> {
    const { task } = await request(`/tasks/${id}`, taskResponseSchema, {
      signal: options.signal,
    });
    return task;
  },

  async createTask(input: CreateTaskRequest, options: RequestOptions = {}): Promise<TaskDto> {
    const { task } = await request("/tasks", taskResponseSchema, {
      method: "POST",
      body: jsonBody(input),
      signal: options.signal,
    });
    return task;
  },

  async updateTask(
    id: string,
    input: UpdateTaskRequest,
    options: RequestOptions = {},
  ): Promise<TaskDto> {
    const { task } = await request(`/tasks/${id}`, taskResponseSchema, {
      method: "PATCH",
      body: jsonBody(input),
      signal: options.signal,
    });
    return task;
  },

  deleteTask(id: string, options: RequestOptions = {}): Promise<void> {
    return request(`/tasks/${id}`, noContentSchema, {
      method: "DELETE",
      signal: options.signal,
    });
  },

  getAvailability(options: RequestOptions = {}): Promise<AvailabilityDto> {
    return request("/availability", availabilityDtoSchema, { signal: options.signal });
  },

  updateAvailability(
    input: UpdateAvailabilityRequest,
    options: RequestOptions = {},
  ): Promise<AvailabilityDto> {
    return request("/availability", availabilityDtoSchema, {
      method: "PUT",
      body: jsonBody(input),
      signal: options.signal,
    });
  },

  // The ranking is computed by the server engine; the web only renders it.
  today(options: RequestOptions = {}): Promise<TodayDto> {
    return request("/today", todayDtoSchema, { signal: options.signal });
  },

  // Downloads the full workspace export (P3-T7) as a Blob. The payload is
  // validated against the shared schema before it is offered as a backup,
  // so a contract drift fails here instead of saving a broken file. The
  // filename comes from the server's Content-Disposition header.
  async exportWorkspace(options: RequestOptions = {}): Promise<{ blob: Blob; filename: string }> {
    const response = await fetch(`${API_BASE}/workspace/export`, {
      signal: options.signal,
      credentials: "same-origin",
    });

    if (!response.ok) {
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      const envelope = errorEnvelopeSchema.safeParse(payload);
      if (envelope.success) {
        const { code, message, details } = envelope.data.error;
        throw new ApiClientError(response.status, code, message, details);
      }
      throw new ApiClientError(
        response.status,
        "HTTP_ERROR",
        `Request failed with status ${response.status}`,
      );
    }

    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = null;
    }
    const parsed = workspaceExportSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ApiClientError(
        response.status,
        "INVALID_RESPONSE",
        "The API response did not match the expected schema",
        parsed.error.issues,
      );
    }

    return {
      blob: new Blob([text], { type: "application/json" }),
      filename: filenameFromContentDisposition(
        response.headers.get("content-disposition"),
        "loadline-export.json",
      ),
    };
  },

  // --- Study sessions (P4-T4) -------------------------------------------
  // The session lives in the database: starting, pausing and stopping are
  // server transitions, so the timer survives reloads and devices. Only
  // one session may be open per workspace (409 SESSION_ALREADY_ACTIVE).

  async startSession(taskId: string, options: RequestOptions = {}): Promise<StudySessionDto> {
    const { session } = await request(`/tasks/${taskId}/sessions/start`, sessionResponseSchema, {
      method: "POST",
      signal: options.signal,
    });
    return session;
  },

  async pauseSession(sessionId: string, options: RequestOptions = {}): Promise<StudySessionDto> {
    const { session } = await request(`/sessions/${sessionId}/pause`, sessionResponseSchema, {
      method: "POST",
      signal: options.signal,
    });
    return session;
  },

  async resumeSession(sessionId: string, options: RequestOptions = {}): Promise<StudySessionDto> {
    const { session } = await request(`/sessions/${sessionId}/resume`, sessionResponseSchema, {
      method: "POST",
      signal: options.signal,
    });
    return session;
  },

  // Without remainingMinutes the server applies its own proposal
  // max(0, remaining − worked); the UI sends the value only when edited.
  stopSession(
    sessionId: string,
    input: StopSessionRequest = {},
    options: RequestOptions = {},
  ): Promise<StopSessionResult> {
    return request(`/sessions/${sessionId}/stop`, stopSessionResponseSchema, {
      method: "POST",
      body: jsonBody(input),
      signal: options.signal,
    });
  },

  async addManualSession(
    taskId: string,
    input: ManualSessionRequest,
    options: RequestOptions = {},
  ): Promise<{ session: StudySessionDto; task?: TaskDto }> {
    return request(`/tasks/${taskId}/sessions/manual`, manualSessionResponseSchema, {
      method: "POST",
      body: jsonBody(input),
      signal: options.signal,
    });
  },

  async getActiveSession(options: RequestOptions = {}): Promise<ActiveSessionDto | null> {
    const { session } = await request("/sessions/active", activeSessionResponseSchema, {
      signal: options.signal,
    });
    if (session === null) {
      return null;
    }
    const { taskTitle, title, ...rest } = session;
    return { session: rest, taskTitle: taskTitle ?? title ?? null };
  },

  async listTaskSessions(taskId: string, options: RequestOptions = {}): Promise<StudySessionDto[]> {
    const { sessions } = await request(`/tasks/${taskId}/sessions`, sessionListSchema, {
      signal: options.signal,
    });
    return sessions;
  },

  // Wipes this workspace and re-seeds the example data (P3-T1). The server
  // derives the workspace from the session cookie, never from the client.
  resetDemo(options: RequestOptions = {}): Promise<DemoResetResponseDto> {
    return request("/demo/reset", demoResetResponseSchema, {
      method: "POST",
      signal: options.signal,
    });
  },
};
