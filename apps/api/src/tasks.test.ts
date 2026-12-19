import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { SESSION_COOKIE_NAME } from "./config/session.js";
import { disconnectTestDatabase, resetDatabase, testPrisma } from "./test/database.js";

const NOW = new Date("2030-01-01T00:00:00.000Z");
const MISSING_ID = "00000000-0000-4000-8000-000000000000";

type App = ReturnType<typeof createApp>;

function createTestApp(): App {
  return createApp({ prisma: testPrisma, clock: () => NOW });
}

async function createSessionCookie(app: App): Promise<string> {
  const res = await request(app).post("/api/v1/workspace/session").expect(200);
  const [header] = res.get("Set-Cookie") ?? [];
  const pair = header?.split(";")[0];
  const cookie = pair?.slice(pair.indexOf("=") + 1);
  if (cookie === undefined || cookie === "") {
    throw new Error("Expected POST /workspace/session to set a session cookie");
  }
  return `${SESSION_COOKIE_NAME}=${cookie}`;
}

async function createCourse(app: App, cookie: string, name = "Matemáticas"): Promise<string> {
  const res = await request(app).post("/api/v1/courses").set("Cookie", cookie).send({ name });
  expect(res.status).toBe(201);
  return res.body.course.id as string;
}

const baseTask = {
  title: "Entregar práctica",
  dueAt: "2030-01-10T18:00:00.000Z",
  estimatedMinutes: 240,
};

async function createTask(
  app: App,
  cookie: string,
  body: Record<string, unknown> = {},
): Promise<{ id: string; [key: string]: unknown }> {
  const res = await request(app)
    .post("/api/v1/tasks")
    .set("Cookie", cookie)
    .send({ ...baseTask, ...body })
    .expect(201);
  return res.body.task as { id: string; [key: string]: unknown };
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe("tasks API", () => {
  it("creates a task with defaults and never exposes workspaceId", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const res = await request(app)
      .post("/api/v1/tasks")
      .set("Cookie", cookie)
      .send({ title: "  Entregar práctica  ", dueAt: baseTask.dueAt, estimatedMinutes: 240 })
      .expect(201);

    expect(res.body.task).toMatchObject({
      courseId: null,
      title: "Entregar práctica",
      description: null,
      type: "OTHER",
      importance: "MEDIUM",
      dueAt: baseTask.dueAt,
      estimatedMinutes: 240,
      // Remaining defaults to the estimate.
      remainingMinutes: 240,
      status: "TODO",
      completedAt: null,
    });
    expect(res.body.task.id).toEqual(expect.any(String));
    expect(res.body.task.createdAt).toEqual(expect.any(String));
    expect(res.body.task).not.toHaveProperty("workspaceId");
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("creates a task linked to a course of the same workspace", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const courseId = await createCourse(app, cookie);

    const task = await createTask(app, cookie, {
      courseId,
      type: "EXAM",
      importance: "HIGH",
      remainingMinutes: 100,
    });

    expect(task).toMatchObject({
      courseId,
      type: "EXAM",
      importance: "HIGH",
      remainingMinutes: 100,
    });
  });

  it("gets a task by id and 404s for a missing one", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const task = await createTask(app, cookie);

    const res = await request(app)
      .get(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .expect(200);
    expect(res.body.task.id).toBe(task.id);

    await request(app)
      .get(`/api/v1/tasks/${MISSING_ID}`)
      .set("Cookie", cookie)
      .expect(404)
      .expect({ error: { code: "NOT_FOUND", message: "Task not found" } });
  });

  it("lists sorted by due date by default and filters by status and course", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const courseId = await createCourse(app, cookie);
    const later = await createTask(app, cookie, {
      title: "Tarde",
      dueAt: "2030-01-20T18:00:00.000Z",
    });
    const sooner = await createTask(app, cookie, {
      title: "Pronto",
      dueAt: "2030-01-05T18:00:00.000Z",
      courseId,
    });
    await request(app)
      .patch(`/api/v1/tasks/${later.id}`)
      .set("Cookie", cookie)
      .send({ status: "DONE" })
      .expect(200);

    const byDefault = await request(app).get("/api/v1/tasks").set("Cookie", cookie).expect(200);
    expect(byDefault.body.tasks.map((t: { id: string }) => t.id)).toEqual([sooner.id, later.id]);

    const onlyDone = await request(app)
      .get("/api/v1/tasks?status=DONE")
      .set("Cookie", cookie)
      .expect(200);
    expect(onlyDone.body.tasks.map((t: { id: string }) => t.id)).toEqual([later.id]);

    const onlyCourse = await request(app)
      .get(`/api/v1/tasks?courseId=${courseId}`)
      .set("Cookie", cookie)
      .expect(200);
    expect(onlyCourse.body.tasks.map((t: { id: string }) => t.id)).toEqual([sooner.id]);

    const byCreated = await request(app)
      .get("/api/v1/tasks?sort=createdAt")
      .set("Cookie", cookie)
      .expect(200);
    expect(byCreated.body.tasks).toHaveLength(2);
  });

  it("edits fields and can clear course and description", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const courseId = await createCourse(app, cookie);
    const task = await createTask(app, cookie, { courseId, description: "Notas" });

    const res = await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ title: "Nuevo título", courseId: null, description: null, importance: "LOW" })
      .expect(200);

    expect(res.body.task).toMatchObject({
      title: "Nuevo título",
      courseId: null,
      description: null,
      importance: "LOW",
    });
  });

  it("deletes a task and then reports it as not found", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const task = await createTask(app, cookie);

    await request(app).delete(`/api/v1/tasks/${task.id}`).set("Cookie", cookie).expect(204);
    expect(await testPrisma.task.count()).toBe(0);

    await request(app)
      .delete(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .expect(404)
      .expect({ error: { code: "NOT_FOUND", message: "Task not found" } });
  });

  it("requires a session cookie on every task route", async () => {
    const app = createTestApp();

    for (const call of [
      request(app).get("/api/v1/tasks"),
      request(app).post("/api/v1/tasks").send(baseTask),
      request(app).get(`/api/v1/tasks/${MISSING_ID}`),
      request(app).patch(`/api/v1/tasks/${MISSING_ID}`).send({ title: "X" }),
      request(app).delete(`/api/v1/tasks/${MISSING_ID}`),
    ]) {
      const res = await call;
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        error: { code: "UNAUTHENTICATED", message: "Authentication required" },
      });
    }
    expect(await testPrisma.task.count()).toBe(0);
  });
});

describe("tasks status transitions", () => {
  it("completing zeroes remaining minutes and stamps completedAt with the server clock", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const task = await createTask(app, cookie);

    const res = await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ status: "DONE", remainingMinutes: 90 })
      .expect(200);

    expect(res.body.task).toMatchObject({
      status: "DONE",
      remainingMinutes: 0,
      completedAt: NOW.toISOString(),
    });
  });

  it("reopening restores remaining minutes to the estimate and clears completedAt", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const task = await createTask(app, cookie);
    await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ status: "DONE" })
      .expect(200);

    const res = await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ status: "IN_PROGRESS" })
      .expect(200);

    expect(res.body.task).toMatchObject({
      status: "IN_PROGRESS",
      remainingMinutes: 240,
      completedAt: null,
    });
  });

  it("reopening with explicit remaining minutes keeps the given value", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const task = await createTask(app, cookie);
    await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ status: "DONE" })
      .expect(200);

    const res = await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ status: "TODO", remainingMinutes: 45 })
      .expect(200);

    expect(res.body.task).toMatchObject({
      status: "TODO",
      remainingMinutes: 45,
      completedAt: null,
    });
  });

  it("giving a completed task remaining minutes reopens it without a status", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const task = await createTask(app, cookie);
    await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ status: "DONE" })
      .expect(200);

    const res = await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ remainingMinutes: 30 })
      .expect(200);

    expect(res.body.task).toMatchObject({
      status: "TODO",
      remainingMinutes: 30,
      completedAt: null,
    });
  });

  it("moving between open states does not touch remaining minutes or completedAt", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const task = await createTask(app, cookie, { remainingMinutes: 120 });

    const res = await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({ status: "IN_PROGRESS" })
      .expect(200);

    expect(res.body.task).toMatchObject({
      status: "IN_PROGRESS",
      remainingMinutes: 120,
      completedAt: null,
    });
  });
});

describe("tasks validation and course ownership", () => {
  it.each([
    ["a missing title", { dueAt: baseTask.dueAt, estimatedMinutes: 60 }],
    ["an empty title", { ...baseTask, title: "   " }],
    ["a malformed dueAt", { ...baseTask, dueAt: "tomorrow" }],
    ["negative estimated minutes", { ...baseTask, estimatedMinutes: -5 }],
    ["a client-supplied status", { ...baseTask, status: "DONE" }],
    ["a client-supplied workspaceId", { ...baseTask, workspaceId: MISSING_ID }],
    ["a client-supplied completedAt", { ...baseTask, completedAt: NOW.toISOString() }],
    ["an unknown field", { ...baseTask, surprise: true }],
  ])("rejects creating a task with %s", async (_label, body) => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const res = await request(app).post("/api/v1/tasks").set("Cookie", cookie).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(await testPrisma.task.count()).toBe(0);
  });

  it("rejects an empty patch and a malformed id", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const task = await createTask(app, cookie);

    const empty = await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookie)
      .send({});
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe("VALIDATION_ERROR");

    const badId = await request(app).get("/api/v1/tasks/not-a-uuid").set("Cookie", cookie);
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("404s when the course does not exist or belongs to another workspace", async () => {
    const app = createTestApp();
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);
    const courseB = await createCourse(app, cookieB, "Asignatura de B");

    for (const courseId of [MISSING_ID, courseB]) {
      const res = await request(app)
        .post("/api/v1/tasks")
        .set("Cookie", cookieA)
        .send({ ...baseTask, courseId });
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Course not found" } });
    }
    expect(await testPrisma.task.count()).toBe(0);

    // Same rule when reassigning an existing task.
    const task = await createTask(app, cookieA);
    const res = await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Cookie", cookieA)
      .send({ courseId: courseB });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Course not found" } });
  });
});

describe("tasks workspace isolation", () => {
  it("workspace A cannot list, read, edit, complete or delete workspace B's task", async () => {
    const app = createTestApp();
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);
    const taskB = await createTask(app, cookieB, { title: "Tarea de B" });

    const listA = await request(app).get("/api/v1/tasks").set("Cookie", cookieA).expect(200);
    expect(listA.body.tasks).toEqual([]);

    // Indistinguishable from a missing task: 404, never 403.
    for (const call of [
      request(app).get(`/api/v1/tasks/${taskB.id}`).set("Cookie", cookieA),
      request(app)
        .patch(`/api/v1/tasks/${taskB.id}`)
        .set("Cookie", cookieA)
        .send({ title: "Robada" }),
      request(app)
        .patch(`/api/v1/tasks/${taskB.id}`)
        .set("Cookie", cookieA)
        .send({ status: "DONE" }),
      request(app).delete(`/api/v1/tasks/${taskB.id}`).set("Cookie", cookieA),
    ]) {
      const res = await call;
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Task not found" } });
    }

    const stored = await testPrisma.task.findFirstOrThrow();
    expect(stored.title).toBe("Tarea de B");
    expect(stored.status).toBe("TODO");

    const listB = await request(app).get("/api/v1/tasks").set("Cookie", cookieB).expect(200);
    expect(listB.body.tasks.map((t: { id: string }) => t.id)).toEqual([taskB.id]);
  });
});
