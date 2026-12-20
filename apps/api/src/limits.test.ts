import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import type { ApiLimitsOverrides } from "./config/limits.js";
import { SESSION_COOKIE_NAME } from "./config/session.js";
import { disconnectTestDatabase, resetDatabase, testPrisma } from "./test/database.js";

// Integration tests for P3-T2 demo limits against the real test Postgres.
// Quotas and rate limits are injected at tiny values so the rejections are
// exercised without hundreds of requests.

const NOW = new Date("2030-01-07T09:00:00.000Z");

type App = ReturnType<typeof createApp>;

function createTestApp(limits: ApiLimitsOverrides, seedDemoData = false): App {
  return createApp({ prisma: testPrisma, clock: () => NOW, seedDemoData, limits });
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

function taskBody(title: string): Record<string, unknown> {
  return { title, dueAt: "2030-01-20T18:00:00.000Z", estimatedMinutes: 60 };
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe("per-workspace quotas (P3-T2)", () => {
  it("rejects courses above the quota with 409 QUOTA_EXCEEDED", async () => {
    const app = createTestApp({ maxCoursesPerWorkspace: 2, rateLimit: false });
    const cookie = await createSessionCookie(app);

    await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "A" })
      .expect(201);
    await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "B" })
      .expect(201);

    const res = await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "C" })
      .expect(409);
    expect(res.body.error.code).toBe("QUOTA_EXCEEDED");
    expect(res.body.error.details).toEqual({ resource: "courses", limit: 2 });

    // Deleting frees quota again.
    const list = await request(app).get("/api/v1/courses").set("Cookie", cookie).expect(200);
    const first = list.body.courses[0] as { id: string };
    await request(app).delete(`/api/v1/courses/${first.id}`).set("Cookie", cookie).expect(204);
    await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "C" })
      .expect(201);
  });

  it("rejects tasks above the quota with 409 QUOTA_EXCEEDED", async () => {
    const app = createTestApp({ maxTasksPerWorkspace: 2, rateLimit: false });
    const cookie = await createSessionCookie(app);

    await request(app)
      .post("/api/v1/tasks")
      .set("Cookie", cookie)
      .send(taskBody("Uno"))
      .expect(201);
    await request(app)
      .post("/api/v1/tasks")
      .set("Cookie", cookie)
      .send(taskBody("Dos"))
      .expect(201);

    const res = await request(app)
      .post("/api/v1/tasks")
      .set("Cookie", cookie)
      .send(taskBody("Tres"))
      .expect(409);
    expect(res.body.error.code).toBe("QUOTA_EXCEEDED");
    expect(res.body.error.details).toEqual({ resource: "tasks", limit: 2 });
  });

  it("counts archived courses and completed tasks towards the quota", async () => {
    const app = createTestApp({
      maxCoursesPerWorkspace: 1,
      maxTasksPerWorkspace: 1,
      rateLimit: false,
    });
    const cookie = await createSessionCookie(app);

    const course = await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "A" })
      .expect(201);
    await request(app)
      .patch(`/api/v1/courses/${course.body.course.id as string}`)
      .set("Cookie", cookie)
      .send({ archived: true })
      .expect(200);
    await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "B" })
      .expect(409);

    const task = await request(app)
      .post("/api/v1/tasks")
      .set("Cookie", cookie)
      .send(taskBody("Uno"))
      .expect(201);
    await request(app)
      .patch(`/api/v1/tasks/${task.body.task.id as string}`)
      .set("Cookie", cookie)
      .send({ status: "DONE" })
      .expect(200);
    await request(app)
      .post("/api/v1/tasks")
      .set("Cookie", cookie)
      .send(taskBody("Dos"))
      .expect(409);
  });

  it("keeps quotas isolated per workspace", async () => {
    const app = createTestApp({
      maxCoursesPerWorkspace: 1,
      maxTasksPerWorkspace: 1,
      rateLimit: false,
    });
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);

    await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookieA)
      .send({ name: "A" })
      .expect(201);
    await request(app).post("/api/v1/tasks").set("Cookie", cookieA).send(taskBody("A")).expect(201);
    await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookieA)
      .send({ name: "A2" })
      .expect(409);

    // Workspace B has its own allowance, untouched by A's usage.
    await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookieB)
      .send({ name: "B" })
      .expect(201);
    await request(app).post("/api/v1/tasks").set("Cookie", cookieB).send(taskBody("B")).expect(201);
  });

  it("never lets the demo seed or reset collide with the quotas", async () => {
    // Quotas below the seed size (3 courses, 7 tasks) on purpose.
    const app = createTestApp(
      { maxCoursesPerWorkspace: 1, maxTasksPerWorkspace: 1, rateLimit: false },
      true,
    );
    const cookie = await createSessionCookie(app);

    const courses = await request(app)
      .get("/api/v1/courses?archived=all")
      .set("Cookie", cookie)
      .expect(200);
    expect(courses.body.courses).toHaveLength(3);
    const tasks = await request(app).get("/api/v1/tasks").set("Cookie", cookie).expect(200);
    expect(tasks.body.tasks).toHaveLength(7);

    // Reset re-seeds the same amounts without tripping the quota either.
    await request(app).post("/api/v1/demo/reset").set("Cookie", cookie).send({}).expect(200);
    const afterReset = await request(app).get("/api/v1/tasks").set("Cookie", cookie).expect(200);
    expect(afterReset.body.tasks).toHaveLength(7);
  });
});

describe("rate limiting through the API (P3-T2)", () => {
  it("limits workspace session creation per IP with 429 and Retry-After", async () => {
    const app = createTestApp({
      rateLimit: {
        windowMs: 60_000,
        maxRequests: 100,
        sessionMaxRequests: 2,
        writeMaxRequests: 100,
        demoResetMaxRequests: 100,
      },
    });

    await createSessionCookie(app);
    await createSessionCookie(app);
    const res = await request(app).post("/api/v1/workspace/session").expect(429);
    expect(res.headers["retry-after"]).toBe("60");
    expect(res.body.error.code).toBe("RATE_LIMITED");
  });
});
