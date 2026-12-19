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

async function createTask(
  app: App,
  cookie: string,
  body: Record<string, unknown>,
): Promise<{ id: string; [key: string]: unknown }> {
  const res = await request(app).post("/api/v1/tasks").set("Cookie", cookie).send(body).expect(201);
  return res.body.task as { id: string; [key: string]: unknown };
}

interface TodayItemBody {
  task: { id: string; title: string; [key: string]: unknown };
  rank: number;
  tier: string;
  pressure: number;
  noCapacity: boolean;
  importanceWeight: number;
  score: number;
  availableMinutes: number;
  daysUntilDue: number;
  reasons: string[];
}

async function getToday(app: App, cookie: string): Promise<TodayItemBody[]> {
  const res = await request(app).get("/api/v1/today").set("Cookie", cookie).expect(200);
  return res.body.items as TodayItemBody[];
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe("today API", () => {
  it("returns an empty ranking for a workspace without tasks", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    const res = await request(app).get("/api/v1/today").set("Cookie", cookie).expect(200);

    expect(res.body).toEqual({
      generatedAt: NOW.toISOString(),
      timezone: "Europe/Madrid",
      overload: {
        feasible: true,
        deficitMinutes: 0,
        deadline: null,
        demandMinutes: 0,
        capacityMinutes: 0,
      },
      items: [],
    });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("ranks overdue first, then critical, then comfortable, excluding DONE", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    await createTask(app, cookie, {
      title: "Holgada",
      dueAt: "2030-01-12T17:00:00.000Z",
      estimatedMinutes: 60,
      importance: "MEDIUM",
    });
    await createTask(app, cookie, {
      title: "Crítica",
      dueAt: "2030-01-09T17:00:00.000Z",
      estimatedMinutes: 500,
      importance: "HIGH",
    });
    await createTask(app, cookie, {
      title: "Vencida",
      dueAt: "2030-01-06T17:00:00.000Z",
      estimatedMinutes: 60,
      importance: "LOW",
    });
    const done = await createTask(app, cookie, {
      title: "Hecha",
      dueAt: "2030-01-08T17:00:00.000Z",
      estimatedMinutes: 600,
      importance: "HIGH",
    });
    await request(app)
      .patch(`/api/v1/tasks/${done.id}`)
      .set("Cookie", cookie)
      .send({ status: "DONE" })
      .expect(200);

    const res = await request(app).get("/api/v1/today").set("Cookie", cookie).expect(200);
    const items = res.body.items as TodayItemBody[];

    expect(res.body.generatedAt).toBe(NOW.toISOString());
    expect(res.body.timezone).toBe("Europe/Madrid");
    expect(items.map((item) => item.task.title)).toEqual(["Vencida", "Crítica", "Holgada"]);
    expect(items.map((item) => item.rank)).toEqual([1, 2, 3]);

    const [overdue, critical, comfortable] = items as [TodayItemBody, TodayItemBody, TodayItemBody];
    expect(overdue).toMatchObject({
      tier: "OVERDUE",
      availableMinutes: 0,
      noCapacity: true,
      daysUntilDue: -1,
      reasons: ["OVERDUE", "NO_TIME_LEFT"],
    });
    // Defaults: Monday + Tuesday at 180 minutes each (due day excluded).
    expect(critical).toMatchObject({
      tier: "CRITICAL",
      availableMinutes: 360,
      noCapacity: false,
      importanceWeight: 2,
      daysUntilDue: 2,
      reasons: ["TIGHT_SCHEDULE", "HIGH_IMPORTANCE"],
    });
    expect(critical.pressure).toBeCloseTo(500 / 360);
    expect(critical.score).toBeCloseTo((500 / 360) * 2);
    // Monday to Friday at the 180-minute default.
    expect(comfortable).toMatchObject({
      tier: "ON_TRACK",
      availableMinutes: 900,
      daysUntilDue: 5,
      reasons: ["COMFORTABLE"],
    });
    for (const item of items) {
      expect(item.task).not.toHaveProperty("workspaceId");
    }
  });

  it("uses stored availability instead of the defaults once a week is saved", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    await createTask(app, cookie, {
      title: "Práctica",
      dueAt: "2030-01-09T17:00:00.000Z",
      estimatedMinutes: 180,
      importance: "MEDIUM",
    });

    // Defaults: 360 available minutes, pressure 0.5 -> AT_RISK.
    const [withDefaults] = await getToday(app, cookie);
    expect(withDefaults).toMatchObject({ tier: "AT_RISK", availableMinutes: 360 });
    expect(withDefaults?.pressure).toBeCloseTo(0.5);

    await request(app)
      .put("/api/v1/availability")
      .set("Cookie", cookie)
      .send({ days: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, minutes: 60 })) })
      .expect(200);

    // Stored week: 120 available minutes, pressure 1.5 -> CRITICAL.
    const [withStored] = await getToday(app, cookie);
    expect(withStored).toMatchObject({ tier: "CRITICAL", availableMinutes: 120 });
    expect(withStored?.pressure).toBeCloseTo(1.5);
  });

  it("never shows another workspace's tasks", async () => {
    const app = createTestApp();
    const cookieA = await createSessionCookie(app);
    const cookieB = await createSessionCookie(app);

    await createTask(app, cookieA, {
      title: "De A",
      dueAt: "2030-01-09T17:00:00.000Z",
      estimatedMinutes: 60,
    });

    expect(await getToday(app, cookieB)).toEqual([]);
    const itemsA = await getToday(app, cookieA);
    expect(itemsA.map((item) => item.task.title)).toEqual(["De A"]);
  });

  it("S9: reports the collective overload deficit through the API", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    // Defaults are 180 min Mon-Fri. A: 300 min due Wednesday (360 capacity).
    // B: 300 min due Thursday (540 capacity). Together: 600 vs 540.
    await createTask(app, cookie, {
      title: "A",
      dueAt: "2030-01-09T17:00:00.000Z",
      estimatedMinutes: 300,
    });
    await createTask(app, cookie, {
      title: "B",
      dueAt: "2030-01-10T17:00:00.000Z",
      estimatedMinutes: 300,
    });

    const res = await request(app).get("/api/v1/today").set("Cookie", cookie).expect(200);

    expect(res.body.overload).toEqual({
      feasible: false,
      deficitMinutes: 60,
      deadline: "2030-01-10T17:00:00.000Z",
      demandMinutes: 600,
      capacityMinutes: 540,
    });
  });

  it("reports a feasible load when cumulative demand fits the capacity", async () => {
    const app = createTestApp();
    const cookie = await createSessionCookie(app);

    await createTask(app, cookie, {
      title: "Holgada",
      dueAt: "2030-01-12T17:00:00.000Z",
      estimatedMinutes: 60,
    });

    const res = await request(app).get("/api/v1/today").set("Cookie", cookie).expect(200);

    // Monday to Friday at the 180-minute default.
    expect(res.body.overload).toEqual({
      feasible: true,
      deficitMinutes: 0,
      deadline: null,
      demandMinutes: 60,
      capacityMinutes: 900,
    });
  });

  it("rejects requests without a session cookie", async () => {
    const app = createTestApp();

    const res = await request(app).get("/api/v1/today").expect(401);

    expect(res.body).toEqual({
      error: { code: "UNAUTHENTICATED", message: "Authentication required" },
    });
  });
});
