import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { SESSION_COOKIE_NAME } from "./config/session.js";
import { disconnectTestDatabase, resetDatabase, testPrisma } from "./test/database.js";

const NOW = new Date("2030-01-01T00:00:00.000Z");

const DEFAULT_DAYS = [
  { weekday: 1, minutes: 180 },
  { weekday: 2, minutes: 180 },
  { weekday: 3, minutes: 180 },
  { weekday: 4, minutes: 180 },
  { weekday: 5, minutes: 180 },
  { weekday: 6, minutes: 120 },
  { weekday: 7, minutes: 120 },
];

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

function week(minutes: readonly number[]): { weekday: number; minutes: number }[] {
  return minutes.map((value, index) => ({ weekday: index + 1, minutes: value }));
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe("availability API", () => {
  it("returns the weekly defaults when nothing is stored, without persisting them", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const res = await request(app).get("/api/v1/availability").set("Cookie", cookie).expect(200);

    expect(res.body).toEqual({ days: DEFAULT_DAYS });
    expect(res.body).not.toHaveProperty("workspaceId");
    expect(res.headers["cache-control"]).toBe("no-store");
    // GET is read-only: defaults are merged in, never written back.
    expect(await testPrisma.availability.count()).toBe(0);
  });

  it("replaces the whole week with PUT and returns it sorted by weekday", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    const shuffled = week([60, 90, 120, 150, 180, 30, 0]).reverse();

    const put = await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookie)
      .send({ days: shuffled })
      .expect(200);
    expect(put.body).toEqual({ days: week([60, 90, 120, 150, 180, 30, 0]) });

    const get = await request(app).get("/api/v1/availability").set("Cookie", cookie).expect(200);
    expect(get.body).toEqual({ days: week([60, 90, 120, 150, 180, 30, 0]) });
    expect(await testPrisma.availability.count()).toBe(7);
  });

  it("merges stored rows over the defaults for days without a row", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookie)
      .send({ days: week([60, 60, 60, 60, 60, 60, 60]) })
      .expect(200);
    // Simulate a partial week (e.g. rows removed outside the API): the
    // missing days must fall back to their defaults on read.
    await testPrisma.availability.deleteMany({ where: { weekday: { in: [6, 7] } } });

    const res = await request(app).get("/api/v1/availability").set("Cookie", cookie).expect(200);

    expect(res.body).toEqual({ days: week([60, 60, 60, 60, 60, 120, 120]) });
  });

  it("a second PUT updates the same seven rows instead of duplicating them", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookie)
      .send({ days: week([60, 60, 60, 60, 60, 60, 60]) })
      .expect(200);
    const second = await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookie)
      .send({ days: week([240, 240, 240, 240, 240, 90, 90]) })
      .expect(200);

    expect(second.body).toEqual({ days: week([240, 240, 240, 240, 240, 90, 90]) });
    expect(await testPrisma.availability.count()).toBe(7);
  });

  it("requires a session cookie on both routes", async () => {
    const app = createTestApp();

    for (const call of [
      request(app).get("/api/v1/availability"),
      request(app)
        .put("/api/v1/availability")
        .send({ days: week([60, 60, 60, 60, 60, 60, 60]) }),
    ]) {
      const res = await call;
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        error: { code: "UNAUTHENTICATED", message: "Authentication required" },
      });
    }
    expect(await testPrisma.availability.count()).toBe(0);
  });
});

describe("availability validation", () => {
  it.each([
    [
      "a duplicated weekday",
      { days: [...week([60, 60, 60, 60, 60, 60]), { weekday: 6, minutes: 60 }] },
    ],
    ["a missing day", { days: week([60, 60, 60, 60, 60, 60]) }],
    ["negative minutes", { days: week([-1, 60, 60, 60, 60, 60, 60]) }],
    ["minutes over a day", { days: week([1441, 60, 60, 60, 60, 60, 60]) }],
    ["fractional minutes", { days: week([90.5, 60, 60, 60, 60, 60, 60]) }],
    ["weekday 8", { days: [...week([60, 60, 60, 60, 60, 60]), { weekday: 8, minutes: 60 }] }],
    ["an unknown field", { days: week([60, 60, 60, 60, 60, 60, 60]), surprise: true }],
    [
      "a client-supplied workspaceId",
      {
        days: week([60, 60, 60, 60, 60, 60, 60]),
        workspaceId: "00000000-0000-4000-8000-000000000000",
      },
    ],
  ])("rejects a PUT with %s and stores nothing", async (_label, body) => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const res = await request(app).put("/api/v1/availability").set("Cookie", cookie).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.message).toBe("Request validation failed");
    expect(Array.isArray(res.body.error.details)).toBe(true);
    expect(await testPrisma.availability.count()).toBe(0);
  });

  it("a rejected PUT leaves a previously stored week untouched", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);
    await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookie)
      .send({ days: week([60, 60, 60, 60, 60, 60, 60]) })
      .expect(200);

    const res = await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookie)
      .send({ days: week([9999, 60, 60, 60, 60, 60, 60]) });

    expect(res.status).toBe(400);
    const get = await request(app).get("/api/v1/availability").set("Cookie", cookie).expect(200);
    expect(get.body).toEqual({ days: week([60, 60, 60, 60, 60, 60, 60]) });
  });
});

describe("availability workspace isolation", () => {
  it("one workspace's week never affects another's", async () => {
    const app = createTestApp();
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);

    await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookieA)
      .send({ days: week([300, 300, 300, 300, 300, 300, 300]) })
      .expect(200);

    // B still sees the untouched defaults.
    const getB = await request(app).get("/api/v1/availability").set("Cookie", cookieB).expect(200);
    expect(getB.body).toEqual({ days: DEFAULT_DAYS });

    await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookieB)
      .send({ days: week([30, 30, 30, 30, 30, 30, 30]) })
      .expect(200);

    // A's week is unchanged by B's write, and both weeks coexist.
    const getA = await request(app).get("/api/v1/availability").set("Cookie", cookieA).expect(200);
    expect(getA.body).toEqual({ days: week([300, 300, 300, 300, 300, 300, 300]) });
    expect(await testPrisma.availability.count()).toBe(14);
  });
});
