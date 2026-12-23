import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { SESSION_COOKIE_NAME } from "./config/session.js";
import { disconnectTestDatabase, resetDatabase, testPrisma } from "./test/database.js";

// Integration tests (P4-T1..T3, P4-T6 groundwork): real Postgres in CI.
// The injected clock is mutable so timer flows never sleep.
const T0 = new Date("2030-01-01T09:00:00.000Z");
const MISSING_ID = "00000000-0000-4000-8000-000000000000";
const minutes = (n: number): Date => new Date(T0.getTime() + n * 60_000);

type App = ReturnType<typeof createApp>;

function createTestApp(now: { value: Date }): App {
  return createApp({ prisma: testPrisma, clock: () => now.value });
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

async function createTask(app: App, cookie: string): Promise<string> {
  const res = await request(app)
    .post("/api/v1/tasks")
    .set("Cookie", cookie)
    .send({ title: "Práctica", dueAt: "2030-01-10T18:00:00.000Z", estimatedMinutes: 240 })
    .expect(201);
  return res.body.task.id as string;
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe("study sessions API", () => {
  it("runs start → pause → resume → stop and updates remaining by proposal", async () => {
    const now = { value: minutes(0) };
    const app = createTestApp(now);
    const cookie = await createSessionCookie(app);
    const taskId = await createTask(app, cookie);

    const started = await request(app)
      .post(`/api/v1/tasks/${taskId}/sessions/start`)
      .set("Cookie", cookie)
      .expect(201);
    expect(started.body.session).toMatchObject({
      taskId,
      taskTitle: "Práctica",
      status: "ACTIVE",
      workedMinutes: 0,
      endedAt: null,
    });
    expect(started.body.session).not.toHaveProperty("workspaceId");
    const sessionId = started.body.session.id as string;

    const active = await request(app)
      .get("/api/v1/sessions/active")
      .set("Cookie", cookie)
      .expect(200);
    expect(active.body.session.id).toBe(sessionId);

    now.value = minutes(25);
    const paused = await request(app)
      .post(`/api/v1/sessions/${sessionId}/pause`)
      .set("Cookie", cookie)
      .expect(200);
    expect(paused.body.session).toMatchObject({ status: "PAUSED", workedMinutes: 25 });

    now.value = minutes(40);
    await request(app)
      .post(`/api/v1/sessions/${sessionId}/resume`)
      .set("Cookie", cookie)
      .expect(200);

    now.value = minutes(65);
    const stopped = await request(app)
      .post(`/api/v1/sessions/${sessionId}/stop`)
      .set("Cookie", cookie)
      .send({})
      .expect(200);
    expect(stopped.body.session).toMatchObject({ status: "COMPLETED", workedMinutes: 50 });
    expect(stopped.body.session.segments).toHaveLength(2);
    expect(stopped.body.task.remainingMinutes).toBe(190);

    const after = await request(app)
      .get("/api/v1/sessions/active")
      .set("Cookie", cookie)
      .expect(200);
    expect(after.body.session).toBeNull();

    const list = await request(app)
      .get(`/api/v1/tasks/${taskId}/sessions`)
      .set("Cookie", cookie)
      .expect(200);
    expect(list.body.sessions).toHaveLength(1);
    expect(list.body.sessions[0].workedMinutes).toBe(50);
  });

  it("409 SESSION_ALREADY_ACTIVE carries the open session; concurrent starts yield one", async () => {
    const now = { value: minutes(0) };
    const app = createTestApp(now);
    const cookie = await createSessionCookie(app);
    const taskId = await createTask(app, cookie);
    const otherTaskId = await createTask(app, cookie);

    const [a, b] = await Promise.all([
      request(app).post(`/api/v1/tasks/${taskId}/sessions/start`).set("Cookie", cookie),
      request(app).post(`/api/v1/tasks/${otherTaskId}/sessions/start`).set("Cookie", cookie),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 409]);
    const conflict = a.status === 409 ? a : b;
    expect(conflict.body.error.code).toBe("SESSION_ALREADY_ACTIVE");
    expect(conflict.body.error.details.session.status).toBe("ACTIVE");
    expect(conflict.body.error.details.session.id).toEqual(expect.any(String));
  });

  it("manual entry closes a session ending now and honours corrected remaining", async () => {
    const now = { value: minutes(100) };
    const app = createTestApp(now);
    const cookie = await createSessionCookie(app);
    const taskId = await createTask(app, cookie);

    const res = await request(app)
      .post(`/api/v1/tasks/${taskId}/sessions/manual`)
      .set("Cookie", cookie)
      .send({ minutes: 45, remainingMinutes: 120 })
      .expect(201);
    expect(res.body.session).toMatchObject({ status: "COMPLETED", workedMinutes: 45 });
    expect(res.body.task.remainingMinutes).toBe(120);
  });

  it("caps an orphaned segment at 12 h on read and leaves it paused", async () => {
    const now = { value: minutes(0) };
    const app = createTestApp(now);
    const cookie = await createSessionCookie(app);
    const taskId = await createTask(app, cookie);
    await request(app)
      .post(`/api/v1/tasks/${taskId}/sessions/start`)
      .set("Cookie", cookie)
      .expect(201);

    now.value = minutes(60 * 30);
    const active = await request(app)
      .get("/api/v1/sessions/active")
      .set("Cookie", cookie)
      .expect(200);
    expect(active.body.session.status).toBe("PAUSED");
    expect(active.body.session.workedMinutes).toBe(720);
  });

  it("isolates workspaces: foreign task/session ids are 404, active is null", async () => {
    const now = { value: minutes(0) };
    const app = createTestApp(now);
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);
    const taskId = await createTask(app, cookieA);
    const started = await request(app)
      .post(`/api/v1/tasks/${taskId}/sessions/start`)
      .set("Cookie", cookieA)
      .expect(201);
    const sessionId = started.body.session.id as string;

    await request(app)
      .post(`/api/v1/tasks/${taskId}/sessions/start`)
      .set("Cookie", cookieB)
      .expect(404);
    await request(app)
      .post(`/api/v1/sessions/${sessionId}/pause`)
      .set("Cookie", cookieB)
      .expect(404);
    await request(app)
      .post(`/api/v1/sessions/${sessionId}/stop`)
      .set("Cookie", cookieB)
      .send({})
      .expect(404);
    await request(app).get(`/api/v1/tasks/${taskId}/sessions`).set("Cookie", cookieB).expect(404);
    const activeB = await request(app)
      .get("/api/v1/sessions/active")
      .set("Cookie", cookieB)
      .expect(200);
    expect(activeB.body.session).toBeNull();

    await request(app)
      .post(`/api/v1/tasks/${MISSING_ID}/sessions/start`)
      .set("Cookie", cookieA)
      .expect(404);
  });

  it("repeated pause/resume cycles sum segments; stop honours corrected remaining", async () => {
    const now = { value: minutes(0) };
    const app = createTestApp(now);
    const cookie = await createSessionCookie(app);
    const taskId = await createTask(app, cookie);
    const started = await request(app)
      .post(`/api/v1/tasks/${taskId}/sessions/start`)
      .set("Cookie", cookie)
      .expect(201);
    const sessionId = started.body.session.id as string;

    now.value = minutes(10);
    await request(app)
      .post(`/api/v1/sessions/${sessionId}/pause`)
      .set("Cookie", cookie)
      .expect(200);
    now.value = minutes(25);
    await request(app)
      .post(`/api/v1/sessions/${sessionId}/resume`)
      .set("Cookie", cookie)
      .expect(200);
    now.value = minutes(40);
    const pausedAgain = await request(app)
      .post(`/api/v1/sessions/${sessionId}/pause`)
      .set("Cookie", cookie)
      .expect(200);
    expect(pausedAgain.body.session.workedMinutes).toBe(25);
    now.value = minutes(90);
    await request(app)
      .post(`/api/v1/sessions/${sessionId}/resume`)
      .set("Cookie", cookie)
      .expect(200);

    now.value = minutes(100);
    const stopped = await request(app)
      .post(`/api/v1/sessions/${sessionId}/stop`)
      .set("Cookie", cookie)
      .send({ remainingMinutes: 200 })
      .expect(200);
    expect(stopped.body.session.segments).toHaveLength(3);
    expect(stopped.body.session.workedMinutes).toBe(35);
    expect(stopped.body.task.remainingMinutes).toBe(200);
  });

  it("orphan: stop and resume as first touch cap at 12 h, never inflate", async () => {
    const now = { value: minutes(0) };
    const app = createTestApp(now);
    const cookie = await createSessionCookie(app);
    const taskId = await createTask(app, cookie);
    const started = await request(app)
      .post(`/api/v1/tasks/${taskId}/sessions/start`)
      .set("Cookie", cookie)
      .expect(201);
    const sessionId = started.body.session.id as string;

    // Interrupted for 30 h; stopping directly counts only the capped 12 h.
    now.value = minutes(60 * 30);
    const stopped = await request(app)
      .post(`/api/v1/sessions/${sessionId}/stop`)
      .set("Cookie", cookie)
      .send({})
      .expect(200);
    expect(stopped.body.session.workedMinutes).toBe(720);
    expect(stopped.body.session.segments[0].endedAt).toBe(minutes(720).toISOString());
    expect(stopped.body.session.endedAt).toBe(minutes(60 * 30).toISOString());
    expect(stopped.body.task.remainingMinutes).toBe(0);

    // A second interrupted session resumed as the first touch: capped, then
    // a fresh segment runs from the resume instant.
    now.value = minutes(60 * 31);
    const restarted = await request(app)
      .post(`/api/v1/tasks/${taskId}/sessions/start`)
      .set("Cookie", cookie)
      .expect(201);
    const secondId = restarted.body.session.id as string;
    now.value = minutes(60 * 51);
    const resumed = await request(app)
      .post(`/api/v1/sessions/${secondId}/resume`)
      .set("Cookie", cookie)
      .expect(200);
    expect(resumed.body.session.status).toBe("ACTIVE");
    expect(resumed.body.session.workedMinutes).toBe(720);
    expect(resumed.body.session.segments).toHaveLength(2);
    expect(resumed.body.session.segments[0].endedAt).toBe(minutes(60 * 31 + 720).toISOString());

    now.value = minutes(60 * 51 + 30);
    const stoppedSecond = await request(app)
      .post(`/api/v1/sessions/${secondId}/stop`)
      .set("Cookie", cookie)
      .send({})
      .expect(200);
    expect(stoppedSecond.body.session.workedMinutes).toBe(750);
  });

  it("concurrent stops: one wins, remaining is deducted once", async () => {
    const now = { value: minutes(0) };
    const app = createTestApp(now);
    const cookie = await createSessionCookie(app);
    const taskId = await createTask(app, cookie);
    const started = await request(app)
      .post(`/api/v1/tasks/${taskId}/sessions/start`)
      .set("Cookie", cookie)
      .expect(201);
    const sessionId = started.body.session.id as string;

    now.value = minutes(50);
    const [a, b] = await Promise.all([
      request(app).post(`/api/v1/sessions/${sessionId}/stop`).set("Cookie", cookie).send({}),
      request(app).post(`/api/v1/sessions/${sessionId}/stop`).set("Cookie", cookie).send({}),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const conflict = a.status === 409 ? a : b;
    expect(conflict.body.error.code).toBe("SESSION_ALREADY_COMPLETED");
    const winner = a.status === 200 ? a : b;
    expect(winner.body.task.remainingMinutes).toBe(190);

    const list = await request(app)
      .get(`/api/v1/tasks/${taskId}/sessions`)
      .set("Cookie", cookie)
      .expect(200);
    expect(list.body.sessions).toHaveLength(1);
    expect(list.body.sessions[0].workedMinutes).toBe(50);
  });

  it("concurrent start and manual entry do not conflict", async () => {
    const now = { value: minutes(100) };
    const app = createTestApp(now);
    const cookie = await createSessionCookie(app);
    const taskId = await createTask(app, cookie);

    const [started, manual] = await Promise.all([
      request(app).post(`/api/v1/tasks/${taskId}/sessions/start`).set("Cookie", cookie),
      request(app)
        .post(`/api/v1/tasks/${taskId}/sessions/manual`)
        .set("Cookie", cookie)
        .send({ minutes: 45 }),
    ]);
    expect(started.status).toBe(201);
    expect(manual.status).toBe(201);
    expect(manual.body.session.status).toBe("COMPLETED");
    expect(manual.body.task.remainingMinutes).toBe(195);

    const active = await request(app)
      .get("/api/v1/sessions/active")
      .set("Cookie", cookie)
      .expect(200);
    expect(active.body.session.id).toBe(started.body.session.id);
  });

  it("another workspace's open session neither blocks nor is touched", async () => {
    const now = { value: minutes(0) };
    const app = createTestApp(now);
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);
    const taskA = await createTask(app, cookieA);
    const taskB = await createTask(app, cookieB);
    const startedA = await request(app)
      .post(`/api/v1/tasks/${taskA}/sessions/start`)
      .set("Cookie", cookieA)
      .expect(201);
    const sessionA = startedA.body.session.id as string;

    // Foreign ids are 404 on every operation, including resume and manual.
    await request(app)
      .post(`/api/v1/sessions/${sessionA}/resume`)
      .set("Cookie", cookieB)
      .expect(404);
    await request(app)
      .post(`/api/v1/tasks/${taskA}/sessions/manual`)
      .set("Cookie", cookieB)
      .send({ minutes: 10 })
      .expect(404);

    // B can still run its own session concurrently with A's.
    const startedB = await request(app)
      .post(`/api/v1/tasks/${taskB}/sessions/start`)
      .set("Cookie", cookieB)
      .expect(201);
    const activeB = await request(app)
      .get("/api/v1/sessions/active")
      .set("Cookie", cookieB)
      .expect(200);
    expect(activeB.body.session.id).toBe(startedB.body.session.id);
    expect(activeB.body.session.taskId).toBe(taskB);

    // A's session is untouched by B's attempts and still running.
    now.value = minutes(15);
    const activeA = await request(app)
      .get("/api/v1/sessions/active")
      .set("Cookie", cookieA)
      .expect(200);
    expect(activeA.body.session.id).toBe(sessionA);
    expect(activeA.body.session.status).toBe("ACTIVE");
    expect(activeA.body.session.workedMinutes).toBe(15);
    const listB = await request(app)
      .get(`/api/v1/tasks/${taskB}/sessions`)
      .set("Cookie", cookieB)
      .expect(200);
    expect(listB.body.sessions).toHaveLength(1);
  });

  it("aggregates estimated vs. real per task and course, closed segments only (P4-T5)", async () => {
    const now = { value: minutes(0) };
    const app = createTestApp(now);
    const cookie = await createSessionCookie(app);
    const course = await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "Cálculo", code: "MAT-101" })
      .expect(201);
    const courseId = course.body.course.id as string;
    expect(course.body.course).toMatchObject({ estimatedMinutes: 0, workedMinutes: 0 });

    const mkTask = async (estimatedMinutes: number): Promise<string> => {
      const res = await request(app)
        .post("/api/v1/tasks")
        .set("Cookie", cookie)
        .send({
          title: "Tarea",
          courseId,
          dueAt: "2030-01-10T18:00:00.000Z",
          estimatedMinutes,
        })
        .expect(201);
      expect(res.body.task.workedMinutes).toBe(0);
      return res.body.task.id as string;
    };
    const taskA = await mkTask(240);
    const taskB = await mkTask(120);

    // 50 manual minutes on A; a running session on B counts nothing until
    // it pauses (closed segments only).
    await request(app)
      .post(`/api/v1/tasks/${taskA}/sessions/manual`)
      .set("Cookie", cookie)
      .send({ minutes: 50 })
      .expect(201);
    const started = await request(app)
      .post(`/api/v1/tasks/${taskB}/sessions/start`)
      .set("Cookie", cookie)
      .expect(201);
    now.value = minutes(30);

    const during = await request(app).get("/api/v1/tasks").set("Cookie", cookie).expect(200);
    const byId = new Map(
      (during.body.tasks as { id: string; workedMinutes: number }[]).map((t) => [
        t.id,
        t.workedMinutes,
      ]),
    );
    expect(byId.get(taskA)).toBe(50);
    expect(byId.get(taskB)).toBe(0);

    await request(app)
      .post(`/api/v1/sessions/${started.body.session.id as string}/pause`)
      .set("Cookie", cookie)
      .expect(200);

    const detail = await request(app)
      .get(`/api/v1/tasks/${taskB}`)
      .set("Cookie", cookie)
      .expect(200);
    expect(detail.body.task).toMatchObject({ estimatedMinutes: 120, workedMinutes: 30 });

    const today = await request(app).get("/api/v1/today").set("Cookie", cookie).expect(200);
    const todayWorked = new Map(
      (today.body.items as { task: { id: string; workedMinutes: number } }[]).map((item) => [
        item.task.id,
        item.task.workedMinutes,
      ]),
    );
    expect(todayWorked.get(taskA)).toBe(50);
    expect(todayWorked.get(taskB)).toBe(30);

    const courses = await request(app).get("/api/v1/courses").set("Cookie", cookie).expect(200);
    expect(courses.body.courses).toHaveLength(1);
    expect(courses.body.courses[0]).toMatchObject({
      id: courseId,
      estimatedMinutes: 360,
      workedMinutes: 80,
    });

    // Isolation: another workspace sees none of these totals.
    const cookieB = await createSessionCookie(app);
    const foreignCourses = await request(app)
      .get("/api/v1/courses")
      .set("Cookie", cookieB)
      .expect(200);
    expect(foreignCourses.body.courses).toEqual([]);
    const foreignTasks = await request(app).get("/api/v1/tasks").set("Cookie", cookieB).expect(200);
    expect(foreignTasks.body.tasks).toEqual([]);
  });
});
