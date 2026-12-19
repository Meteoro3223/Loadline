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

async function createCourse(
  app: App,
  cookie: string,
  body: Record<string, unknown> = { name: "Matemáticas" },
): Promise<{ id: string; [key: string]: unknown }> {
  const res = await request(app)
    .post("/api/v1/courses")
    .set("Cookie", cookie)
    .send(body)
    .expect(201);
  return res.body.course as { id: string; [key: string]: unknown };
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe("courses API", () => {
  it("creates a course with defaults and never exposes workspaceId", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const res = await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "  Matemáticas  ", code: "MAT101" })
      .expect(201);

    expect(res.body.course).toMatchObject({
      name: "Matemáticas",
      code: "MAT101",
      color: "#64748b",
      archivedAt: null,
    });
    expect(res.body.course.id).toEqual(expect.any(String));
    expect(res.body.course).not.toHaveProperty("workspaceId");
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("lists active courses by default and filters archived ones on request", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const active = await createCourse(app, cookie, { name: "Física" });
    const archived = await createCourse(app, cookie, { name: "Química" });
    await request(app)
      .patch(`/api/v1/courses/${archived.id}`)
      .set("Cookie", cookie)
      .send({ archived: true })
      .expect(200);

    const byDefault = await request(app).get("/api/v1/courses").set("Cookie", cookie).expect(200);
    expect(byDefault.body.courses.map((c: { id: string }) => c.id)).toEqual([active.id]);

    const onlyArchived = await request(app)
      .get("/api/v1/courses?archived=true")
      .set("Cookie", cookie)
      .expect(200);
    expect(onlyArchived.body.courses.map((c: { id: string }) => c.id)).toEqual([archived.id]);

    const all = await request(app)
      .get("/api/v1/courses?archived=all")
      .set("Cookie", cookie)
      .expect(200);
    expect(all.body.courses).toHaveLength(2);
  });

  it("edits fields, archives with the server clock and unarchives", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const course = await createCourse(app, cookie, { name: "Historia", code: "HIS1" });

    const edited = await request(app)
      .patch(`/api/v1/courses/${course.id}`)
      .set("Cookie", cookie)
      .send({ name: "Historia del arte", code: null, color: "#ff0000" })
      .expect(200);
    expect(edited.body.course).toMatchObject({
      name: "Historia del arte",
      code: null,
      color: "#ff0000",
      archivedAt: null,
    });

    const archivedRes = await request(app)
      .patch(`/api/v1/courses/${course.id}`)
      .set("Cookie", cookie)
      .send({ archived: true })
      .expect(200);
    expect(archivedRes.body.course.archivedAt).toBe(NOW.toISOString());

    const unarchived = await request(app)
      .patch(`/api/v1/courses/${course.id}`)
      .set("Cookie", cookie)
      .send({ archived: false })
      .expect(200);
    expect(unarchived.body.course.archivedAt).toBeNull();
  });

  it("deletes a course and then reports it as not found", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const course = await createCourse(app, cookie);

    await request(app).delete(`/api/v1/courses/${course.id}`).set("Cookie", cookie).expect(204);
    expect(await testPrisma.course.count()).toBe(0);

    const res = await request(app)
      .delete(`/api/v1/courses/${course.id}`)
      .set("Cookie", cookie)
      .expect(404);
    expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Course not found" } });
  });

  it("returns 404 for a well-formed id that does not exist", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    await request(app)
      .patch(`/api/v1/courses/${MISSING_ID}`)
      .set("Cookie", cookie)
      .send({ name: "Nada" })
      .expect(404)
      .expect({ error: { code: "NOT_FOUND", message: "Course not found" } });
  });

  it("requires a session cookie on every course route", async () => {
    const app = createTestApp();

    for (const call of [
      request(app).get("/api/v1/courses"),
      request(app).post("/api/v1/courses").send({ name: "Matemáticas" }),
      request(app).patch(`/api/v1/courses/${MISSING_ID}`).send({ name: "X" }),
      request(app).delete(`/api/v1/courses/${MISSING_ID}`),
    ]) {
      const res = await call;
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        error: { code: "UNAUTHENTICATED", message: "Authentication required" },
      });
    }
    expect(await testPrisma.course.count()).toBe(0);
  });
});

describe("courses validation", () => {
  it.each([
    ["a missing name", {}],
    ["an empty name", { name: "   " }],
    ["a name over the limit", { name: "x".repeat(121) }],
    ["a non-hex colour", { name: "Matemáticas", color: "red" }],
    ["an unknown field", { name: "Matemáticas", surprise: true }],
    ["a client-supplied workspaceId", { name: "Matemáticas", workspaceId: MISSING_ID }],
    ["a client-supplied archivedAt", { name: "Matemáticas", archivedAt: NOW.toISOString() }],
  ])("rejects creating a course with %s", async (_label, body) => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const res = await request(app).post("/api/v1/courses").set("Cookie", cookie).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.message).toBe("Request validation failed");
    expect(Array.isArray(res.body.error.details)).toBe(true);
    expect(await testPrisma.course.count()).toBe(0);
  });

  it("reports the offending field path in validation details", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const res = await request(app)
      .post("/api/v1/courses")
      .set("Cookie", cookie)
      .send({ name: "Matemáticas", color: "red" })
      .expect(400);

    expect(res.body.error.details).toEqual([
      { path: "color", message: "color must be a #rrggbb hex value" },
    ]);
  });

  it.each([
    ["an empty patch", {}],
    ["archived as a string", { archived: "yes" }],
    ["an empty name", { name: "" }],
  ])("rejects a patch with %s and leaves the course untouched", async (_label, body) => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const course = await createCourse(app, cookie);

    const res = await request(app)
      .patch(`/api/v1/courses/${course.id}`)
      .set("Cookie", cookie)
      .send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    const stored = await testPrisma.course.findFirstOrThrow();
    expect(stored.name).toBe("Matemáticas");
    expect(stored.archivedAt).toBeNull();
  });

  it("rejects a malformed course id and an unknown archived filter", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const badId = await request(app)
      .patch("/api/v1/courses/not-a-uuid")
      .set("Cookie", cookie)
      .send({ name: "X" });
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe("VALIDATION_ERROR");

    const badFilter = await request(app).get("/api/v1/courses?archived=yes").set("Cookie", cookie);
    expect(badFilter.status).toBe(400);
    expect(badFilter.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("courses workspace isolation", () => {
  it("workspace A cannot list, edit, archive or delete workspace B's course", async () => {
    const app = createTestApp();
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);
    const courseB = await createCourse(app, cookieB, { name: "Asignatura de B" });

    const listA = await request(app)
      .get("/api/v1/courses?archived=all")
      .set("Cookie", cookieA)
      .expect(200);
    expect(listA.body.courses).toEqual([]);

    // Indistinguishable from a missing course: 404, never 403.
    for (const call of [
      request(app)
        .patch(`/api/v1/courses/${courseB.id}`)
        .set("Cookie", cookieA)
        .send({ name: "Robada" }),
      request(app)
        .patch(`/api/v1/courses/${courseB.id}`)
        .set("Cookie", cookieA)
        .send({ archived: true }),
      request(app).delete(`/api/v1/courses/${courseB.id}`).set("Cookie", cookieA),
    ]) {
      const res = await call;
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Course not found" } });
    }

    const stored = await testPrisma.course.findFirstOrThrow();
    expect(stored.name).toBe("Asignatura de B");
    expect(stored.archivedAt).toBeNull();

    // And B still sees and owns it.
    const listB = await request(app).get("/api/v1/courses").set("Cookie", cookieB).expect(200);
    expect(listB.body.courses.map((c: { id: string }) => c.id)).toEqual([courseB.id]);
  });

  it("ignores a workspaceId smuggled through the query string when listing", async () => {
    const app = createTestApp();
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);
    await createCourse(app, cookieB, { name: "Asignatura de B" });
    const workspaceB = await testPrisma.workspace.findFirstOrThrow({
      where: { courses: { some: {} } },
    });

    const res = await request(app)
      .get(`/api/v1/courses?archived=all&workspaceId=${workspaceB.id}`)
      .set("Cookie", cookieA);

    // The strict query schema rejects the unknown key outright.
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});
