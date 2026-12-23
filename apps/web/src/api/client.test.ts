import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiClientError } from "./client.js";

const COURSE_ID = "123e4567-e89b-12d3-a456-426614174000";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockFetch(response: Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("api client", () => {
  it("parses a course list with the shared schema and sends the session cookie", async () => {
    const fetchMock = mockFetch(
      jsonResponse(200, {
        courses: [
          { id: COURSE_ID, name: "Matemáticas", code: null, color: "#0e9594", archivedAt: null },
        ],
      }),
    );

    const courses = await api.listCourses();

    expect(courses).toHaveLength(1);
    expect(courses[0]?.name).toBe("Matemáticas");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/courses",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });

  it("builds the task filter query string, skipping undefined filters", async () => {
    const fetchMock = mockFetch(jsonResponse(200, { tasks: [] }));

    await api.listTasks({ status: "TODO", sort: "dueAt" });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/tasks?status=TODO&sort=dueAt",
      expect.anything(),
    );
  });

  it("throws ApiClientError with code, message and details from the error envelope", async () => {
    mockFetch(
      jsonResponse(400, {
        error: { code: "VALIDATION_ERROR", message: "Invalid input", details: [{ path: "name" }] },
      }),
    );

    const failure = await api.createCourse({ name: "" }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiClientError);
    const clientError = failure as ApiClientError;
    expect(clientError.status).toBe(400);
    expect(clientError.code).toBe("VALIDATION_ERROR");
    expect(clientError.message).toBe("Invalid input");
    expect(clientError.details).toEqual([{ path: "name" }]);
  });

  it("resolves deletes on 204 without a body", async () => {
    mockFetch(new Response(null, { status: 204 }));

    await expect(api.deleteTask(COURSE_ID)).resolves.toBeUndefined();
  });

  it("returns the degraded health payload on 503 instead of throwing", async () => {
    mockFetch(jsonResponse(503, { status: "degraded", db: "down" }));

    await expect(api.health()).resolves.toEqual({ status: "degraded", db: "down" });
  });

  it("rejects responses that do not match the shared schema", async () => {
    mockFetch(jsonResponse(200, { courses: [{ id: "not-a-uuid" }] }));

    const failure = await api.listCourses().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiClientError);
    expect((failure as ApiClientError).code).toBe("INVALID_RESPONSE");
  });

  it("bootstraps the workspace session via POST /workspace/session", async () => {
    const fetchMock = mockFetch(jsonResponse(200, { workspace: { timezone: "Europe/Madrid" } }));

    const workspace = await api.getWorkspace();

    expect(workspace.workspace.timezone).toBe("Europe/Madrid");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/workspace/session",
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
  });
  it("parses the today ranking with the shared schema", async () => {
    const fetchMock = mockFetch(
      jsonResponse(200, {
        generatedAt: "2030-01-07T08:00:00.000Z",
        timezone: "Europe/Madrid",
        overload: {
          feasible: true,
          deficitMinutes: 0,
          deadline: null,
          demandMinutes: 240,
          capacityMinutes: 360,
        },
        items: [
          {
            task: {
              id: COURSE_ID,
              courseId: null,
              title: "Práctica",
              description: null,
              type: "ASSIGNMENT",
              importance: "HIGH",
              dueAt: "2030-01-09T17:00:00.000Z",
              estimatedMinutes: 240,
              remainingMinutes: 240,
              status: "TODO",
              completedAt: null,
              createdAt: "2030-01-01T09:00:00.000Z",
            },
            rank: 1,
            tier: "AT_RISK",
            pressure: 0.67,
            noCapacity: false,
            importanceWeight: 2,
            score: 1.33,
            availableMinutes: 360,
            daysUntilDue: 2,
            reasons: ["TIGHT_SCHEDULE", "HIGH_IMPORTANCE"],
          },
        ],
      }),
    );

    const today = await api.today();

    expect(today.timezone).toBe("Europe/Madrid");
    expect(today.items[0]?.task.title).toBe("Práctica");
    expect(today.items[0]?.tier).toBe("AT_RISK");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/today",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });

  it("downloads the workspace export as a validated blob with the server filename", async () => {
    const payload = {
      version: 1,
      exportedAt: "2030-01-07T08:00:00.000Z",
      timezone: "Europe/Madrid",
      courses: [],
      tasks: [],
      availability: {
        days: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
          weekday,
          minutes: weekday <= 5 ? 180 : 120,
        })),
      },
    };
    const fetchMock = mockFetch(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "content-disposition": 'attachment; filename="loadline-export-2030-01-07.json"',
        },
      }),
    );

    const { blob, filename } = await api.exportWorkspace();

    expect(filename).toBe("loadline-export-2030-01-07.json");
    expect(blob.type).toBe("application/json");
    expect(JSON.parse(await blob.text())).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/workspace/export",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });

  it("rejects an export payload that does not match the shared schema", async () => {
    mockFetch(jsonResponse(200, { version: 99 }));

    const failure = await api.exportWorkspace().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiClientError);
    expect((failure as ApiClientError).code).toBe("INVALID_RESPONSE");
  });
  it("starts a study session and parses the server segments", async () => {
    const session = {
      id: "session-1",
      taskId: COURSE_ID,
      status: "ACTIVE",
      startedAt: "2026-12-23T17:00:00.000Z",
      endedAt: null,
      workedMinutes: 0,
      segments: [{ startedAt: "2026-12-23T17:00:00.000Z", endedAt: null }],
    };
    const fetchMock = mockFetch(jsonResponse(201, { session }));

    await expect(api.startSession(COURSE_ID)).resolves.toEqual(session);
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/tasks/${COURSE_ID}/sessions/start`,
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
  });

  it("normalises the active session title and accepts none", async () => {
    mockFetch(
      jsonResponse(200, {
        session: {
          id: "session-1",
          taskId: COURSE_ID,
          title: "Práctica",
          status: "PAUSED",
          startedAt: "2026-12-23T17:00:00.000Z",
          endedAt: null,
          workedMinutes: 25,
          segments: [
            { startedAt: "2026-12-23T17:00:00.000Z", endedAt: "2026-12-23T17:25:00.000Z" },
          ],
        },
      }),
    );
    const active = await api.getActiveSession();
    expect(active?.taskTitle).toBe("Práctica");
    expect(active?.session.workedMinutes).toBe(25);

    mockFetch(jsonResponse(200, { session: null }));
    await expect(api.getActiveSession()).resolves.toBeNull();
  });

  it("surfaces SESSION_ALREADY_ACTIVE as a typed error", async () => {
    mockFetch(
      jsonResponse(409, {
        error: { code: "SESSION_ALREADY_ACTIVE", message: "A session is already active" },
      }),
    );
    const failure = await api.startSession(COURSE_ID).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiClientError);
    expect((failure as ApiClientError).code).toBe("SESSION_ALREADY_ACTIVE");
    expect((failure as ApiClientError).status).toBe(409);
  });

  it("posts the demo reset and parses the counts", async () => {
    const fetchMock = mockFetch(jsonResponse(200, { demo: { courses: 3, tasks: 7 } }));

    await expect(api.resetDemo()).resolves.toEqual({ demo: { courses: 3, tasks: 7 } });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/demo/reset",
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
  });
});
