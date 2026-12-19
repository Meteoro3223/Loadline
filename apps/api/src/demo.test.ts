import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { SESSION_COOKIE_NAME } from "./config/session.js";
import { disconnectTestDatabase, resetDatabase, testPrisma } from "./test/database.js";

// Monday 09:00 in Europe/Madrid (the default workspace timezone).
const NOW = new Date("2030-01-07T08:00:00.000Z");

type App = ReturnType<typeof createApp>;

function createSeededApp(): App {
  return createApp({ prisma: testPrisma, clock: () => NOW, seedDemoData: true });
}

function createUnseededApp(): App {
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

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe("demo seed (P3-T1)", () => {
  it("seeds a new workspace when seedDemoData is enabled", async () => {
    const app = createSeededApp();
    const cookie = await createSessionCookie(app);

    const courses = await request(app).get("/api/v1/courses").set("Cookie", cookie).expect(200);
    expect(courses.body.courses.map((course: { name: string }) => course.name)).toEqual([
      "Cálculo",
      "Historia",
      "Programación",
    ]);

    const tasks = await request(app).get("/api/v1/tasks").set("Cookie", cookie).expect(200);
    expect(tasks.body.tasks).toHaveLength(7);
    for (const task of tasks.body.tasks) {
      expect(task.courseId).not.toBeNull();
      expect(task).not.toHaveProperty("workspaceId");
    }

    // Availability is stored explicitly, not just defaulted on read.
    expect(await testPrisma.availability.count()).toBe(7);
    const availability = await request(app)
      .get("/api/v1/availability")
      .set("Cookie", cookie)
      .expect(200);
    expect(availability.body.days).toEqual([
      { weekday: 1, minutes: 180 },
      { weekday: 2, minutes: 180 },
      { weekday: 3, minutes: 180 },
      { weekday: 4, minutes: 180 },
      { weekday: 5, minutes: 180 },
      { weekday: 6, minutes: 120 },
      { weekday: 7, minutes: 120 },
    ]);

    // The seeded set teaches the product: every tier plus the overload
    // warning, with deadlines relative to the injected clock.
    const today = await request(app).get("/api/v1/today").set("Cookie", cookie).expect(200);
    const tiers = today.body.items.map((item: { tier: string }) => item.tier);
    expect(tiers).toContain("OVERDUE");
    expect(tiers).toContain("CRITICAL");
    expect(tiers).toContain("AT_RISK");
    expect(tiers).toContain("ON_TRACK");
    expect(today.body.overload.feasible).toBe(false);
    expect(today.body.overload.deficitMinutes).toBeGreaterThan(0);
  });

  it("does not seed again when the same session is resumed", async () => {
    const app = createSeededApp();
    const cookie = await createSessionCookie(app);

    await request(app).post("/api/v1/workspace/session").set("Cookie", cookie).expect(200);

    expect(await testPrisma.workspace.count()).toBe(1);
    expect(await testPrisma.course.count()).toBe(3);
    expect(await testPrisma.task.count()).toBe(7);
  });

  it("starts empty when seedDemoData is not enabled", async () => {
    const app = createUnseededApp();
    const cookie = await createSessionCookie(app);

    const courses = await request(app).get("/api/v1/courses").set("Cookie", cookie).expect(200);
    expect(courses.body.courses).toEqual([]);
    const tasks = await request(app).get("/api/v1/tasks").set("Cookie", cookie).expect(200);
    expect(tasks.body.tasks).toEqual([]);
    expect(await testPrisma.availability.count()).toBe(0);
  });
});

describe("POST /api/v1/demo/reset", () => {
  it("replaces the workspace data with a fresh seed", async () => {
    const app = createSeededApp();
    const cookie = await createSessionCookie(app);

    // Visitor tinkering: a custom course and task, and a changed week.
    const course = await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "Asignatura propia", color: "#123456" })
      .expect(201);
    await request(app)
      .post("/api/v1/tasks")
      .set("Cookie", cookie)
      .send({
        title: "Tarea propia",
        courseId: course.body.course.id,
        dueAt: "2030-02-01T17:00:00.000Z",
        estimatedMinutes: 60,
      })
      .expect(201);
    await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookie)
      .send({
        days: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, minutes: 60 })),
      })
      .expect(200);

    const res = await request(app).post("/api/v1/demo/reset").set("Cookie", cookie).expect(200);
    expect(res.body).toEqual({ demo: { courses: 3, tasks: 7 } });

    const courses = await request(app)
      .get("/api/v1/courses?archived=all")
      .set("Cookie", cookie)
      .expect(200);
    expect(courses.body.courses.map((entry: { name: string }) => entry.name)).toEqual([
      "Cálculo",
      "Historia",
      "Programación",
    ]);

    const tasks = await request(app).get("/api/v1/tasks").set("Cookie", cookie).expect(200);
    expect(tasks.body.tasks).toHaveLength(7);
    expect(tasks.body.tasks.map((task: { title: string }) => task.title)).not.toContain(
      "Tarea propia",
    );

    const availability = await request(app)
      .get("/api/v1/availability")
      .set("Cookie", cookie)
      .expect(200);
    expect(availability.body.days[0]).toEqual({ weekday: 1, minutes: 180 });
    expect(availability.body.days[5]).toEqual({ weekday: 6, minutes: 120 });
  });

  it("does not touch another workspace", async () => {
    const app = createSeededApp();
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);

    await request(app)
      .post("/api/v1/tasks")
      .set("Cookie", cookieB)
      .send({
        title: "Tarea intocable",
        dueAt: "2030-02-01T17:00:00.000Z",
        estimatedMinutes: 60,
      })
      .expect(201);

    await request(app).post("/api/v1/demo/reset").set("Cookie", cookieA).expect(200);

    const tasksB = await request(app).get("/api/v1/tasks").set("Cookie", cookieB).expect(200);
    expect(tasksB.body.tasks).toHaveLength(8);
    expect(tasksB.body.tasks.map((task: { title: string }) => task.title)).toContain(
      "Tarea intocable",
    );
    const coursesB = await request(app).get("/api/v1/courses").set("Cookie", cookieB).expect(200);
    expect(coursesB.body.courses).toHaveLength(3);
    expect(await testPrisma.workspace.count()).toBe(2);
  });

  it("answers 401 without a session cookie", async () => {
    const app = createSeededApp();

    const res = await request(app).post("/api/v1/demo/reset").expect(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });
});
