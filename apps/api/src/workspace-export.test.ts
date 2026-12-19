import { workspaceExportSchema } from "@loadline/shared";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { SESSION_COOKIE_NAME } from "./config/session.js";
import { disconnectTestDatabase, resetDatabase, testPrisma } from "./test/database.js";

// Monday 09:00 in Europe/Madrid (the default workspace timezone).
const NOW = new Date("2030-01-07T08:00:00.000Z");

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

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe("workspace export API", () => {
  it("exports courses (incl. archived), tasks (incl. completed) and availability as a download", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const courseRes = await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "Tecnologías Audiovisuales", code: "TAV", color: "#0e9594" })
      .expect(201);
    const courseId = courseRes.body.course.id as string;
    await request(app)
      .patch(`/api/v1/courses/${courseId}`)
      .set("Cookie", cookie)
      .send({ archived: true })
      .expect(200);

    const taskRes = await request(app)
      .post("/api/v1/tasks")
      .set("Cookie", cookie)
      .send({
        title: "Entregar práctica",
        courseId,
        type: "ASSIGNMENT",
        importance: "HIGH",
        dueAt: "2030-01-09T17:00:00.000Z",
        estimatedMinutes: 500,
      })
      .expect(201);
    const taskId = taskRes.body.task.id as string;
    await request(app)
      .patch(`/api/v1/tasks/${taskId}`)
      .set("Cookie", cookie)
      .send({ status: "DONE" })
      .expect(200);

    await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookie)
      .send({
        days: [
          { weekday: 1, minutes: 240 },
          { weekday: 2, minutes: 180 },
          { weekday: 3, minutes: 180 },
          { weekday: 4, minutes: 180 },
          { weekday: 5, minutes: 180 },
          { weekday: 6, minutes: 120 },
          { weekday: 7, minutes: 120 },
        ],
      })
      .expect(200);

    const res = await request(app)
      .get("/api/v1/workspace/export")
      .set("Cookie", cookie)
      .expect(200);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.headers["content-disposition"]).toBe(
      'attachment; filename="loadline-export-2030-01-07.json"',
    );
    expect(res.headers["cache-control"]).toBe("no-store");

    const parsed = workspaceExportSchema.parse(res.body);
    expect(parsed.version).toBe(1);
    expect(parsed.exportedAt).toBe(NOW.toISOString());
    expect(parsed.timezone).toBe("Europe/Madrid");
    expect(parsed.courses).toHaveLength(1);
    expect(parsed.courses[0]).toMatchObject({ id: courseId, name: "Tecnologías Audiovisuales" });
    expect(parsed.courses[0]?.archivedAt).not.toBeNull();
    expect(parsed.tasks).toHaveLength(1);
    expect(parsed.tasks[0]).toMatchObject({ id: taskId, courseId, status: "DONE" });
    expect(parsed.availability.days[0]).toEqual({ weekday: 1, minutes: 240 });
    expect(parsed.availability.days).toHaveLength(7);

    // Ownership and credentials never leave the API, at any level.
    expect(res.text).not.toContain("workspaceId");
    expect(res.text).not.toContain("tokenHash");
  });

  it("exports an empty workspace with default availability", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const res = await request(app)
      .get("/api/v1/workspace/export")
      .set("Cookie", cookie)
      .expect(200);

    const parsed = workspaceExportSchema.parse(res.body);
    expect(parsed.courses).toEqual([]);
    expect(parsed.tasks).toEqual([]);
    expect(parsed.availability.days.map((day) => day.minutes)).toEqual([
      180, 180, 180, 180, 180, 120, 120,
    ]);
  });

  it("only exports the cookie workspace's data", async () => {
    const app = createTestApp();
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);

    await request(app)
      .post("/api/v1/tasks")
      .set("Cookie", cookieA)
      .send({
        title: "Tarea de A",
        dueAt: "2030-01-09T17:00:00.000Z",
        estimatedMinutes: 60,
      })
      .expect(201);
    await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookieB)
      .send({ name: "Asignatura de B" })
      .expect(201);

    const resA = await request(app)
      .get("/api/v1/workspace/export")
      .set("Cookie", cookieA)
      .expect(200);
    const exportA = workspaceExportSchema.parse(resA.body);
    expect(exportA.tasks.map((task) => task.title)).toEqual(["Tarea de A"]);
    expect(exportA.courses).toEqual([]);

    const resB = await request(app)
      .get("/api/v1/workspace/export")
      .set("Cookie", cookieB)
      .expect(200);
    const exportB = workspaceExportSchema.parse(resB.body);
    expect(exportB.tasks).toEqual([]);
    expect(exportB.courses.map((course) => course.name)).toEqual(["Asignatura de B"]);
  });

  it("rejects requests without a session cookie", async () => {
    const app = createTestApp();

    await request(app).get("/api/v1/workspace/export").expect(401);
  });
});
