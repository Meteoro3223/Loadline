import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { createLogger } from "./lib/logger.js";

describe("GET /api/v1/health", () => {
  // The default logger inside createApp is silent, so these tests need no
  // console silencing; logging behaviour is asserted with an injected
  // logger below and in the request-logger tests.

  it("returns 200 when the database is reachable", async () => {
    const app = createApp({
      checkDatabase: (): Promise<void> => Promise.resolve(),
    });

    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", db: "up" });
  });

  it("returns 503 when the database is unreachable", async () => {
    const app = createApp({
      checkDatabase: async () => {
        throw new Error("db down");
      },
    });

    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "degraded", db: "down" });
  });

  it("logs the probe error server-side without changing the response", async () => {
    const raw: string[] = [];
    const app = createApp({
      checkDatabase: async () => {
        throw new Error("db down");
      },
      logger: createLogger({ write: (line) => raw.push(line) }),
    });

    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "degraded", db: "down" });
    const lines = raw.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(lines).toContainEqual(
      expect.objectContaining({
        level: "warn",
        msg: "health check database probe failed",
        error: "db down",
      }),
    );
  });

  it("returns the shared error shape for unknown routes", async () => {
    const app = createApp({
      checkDatabase: (): Promise<void> => Promise.resolve(),
    });

    const res = await request(app).get("/api/v1/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Not found" } });
  });
});
