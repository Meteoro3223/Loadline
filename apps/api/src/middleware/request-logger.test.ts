import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createLogger } from "../lib/logger.js";
import { resolveRequestId } from "./request-logger.js";

function appWithCapturedLogs(): {
  app: ReturnType<typeof createApp>;
  lines: () => Record<string, unknown>[];
  raw: string[];
} {
  const raw: string[] = [];
  const logger = createLogger({ level: "debug", write: (line) => raw.push(line) });
  const boom = Router();
  boom.get("/", () => {
    throw new Error("kaboom-internal-detail");
  });
  // In-memory stand-in for the workspace table only, so the session
  // bootstrap works without Postgres: this file tests logging, not the
  // database (real-DB behaviour is covered by the integration suite).
  const workspaces = new Map<string, Record<string, unknown>>();
  const prisma = {
    workspace: {
      create: ({ data }: { data: { tokenHash: string; lastSeenAt: Date } }) => {
        const record = {
          id: "ws-1",
          tokenHash: data.tokenHash,
          timezone: "Europe/Madrid",
          createdAt: data.lastSeenAt,
          lastSeenAt: data.lastSeenAt,
        };
        workspaces.set(data.tokenHash, record);
        return Promise.resolve(record);
      },
      findUnique: ({ where }: { where: { tokenHash?: string; id?: string } }) =>
        Promise.resolve(
          where.tokenHash !== undefined ? (workspaces.get(where.tokenHash) ?? null) : null,
        ),
      updateMany: () => Promise.resolve({ count: 0 }),
    },
  } as unknown as PrismaClient;
  const app = createApp({
    checkDatabase: (): Promise<void> => Promise.resolve(),
    prisma,
    logger,
    // A probe that blows up: proves the stack reaches the log while the
    // client response stays opaque.
    protectedRouters: [{ path: "/boom", router: boom }],
  });
  return { app, raw, lines: () => raw.map((line) => JSON.parse(line) as Record<string, unknown>) };
}

describe("resolveRequestId", () => {
  it("honours a safe incoming id and replaces unsafe ones", () => {
    expect(resolveRequestId("abc-123_X.y")).toBe("abc-123_X.y");
    expect(resolveRequestId("bad id with spaces")).not.toBe("bad id with spaces");
    expect(resolveRequestId("x".repeat(65))).toHaveLength(36);
    expect(resolveRequestId(undefined)).toHaveLength(36);
    expect(resolveRequestId(["a", "b"])).toHaveLength(36);
  });
});

describe("request logging", () => {
  it("logs method, path without query, status, duration and a generated request id", async () => {
    const { app, lines } = appWithCapturedLogs();
    const res = await request(app)
      .get("/api/v1/health?token=should-not-appear")
      .set("Cookie", "loadline_session=super-secret");

    expect(res.status).toBe(200);
    const requestId = res.headers["x-request-id"] as string;
    expect(requestId).toHaveLength(36);

    const line = lines().find((entry) => entry["msg"] === "request completed");
    expect(line).toMatchObject({
      level: "info",
      requestId,
      method: "GET",
      path: "/api/v1/health",
      status: 200,
    });
    expect(typeof line?.["durationMs"]).toBe("number");
    expect(JSON.stringify(lines())).not.toContain("should-not-appear");
    expect(JSON.stringify(lines())).not.toContain("super-secret");
  });

  it("respects a safe incoming X-Request-Id and echoes it back", async () => {
    const { app, lines } = appWithCapturedLogs();
    const res = await request(app).get("/api/v1/health").set("X-Request-Id", "trace-42");
    expect(res.headers["x-request-id"]).toBe("trace-42");
    expect(lines()[0]).toMatchObject({ requestId: "trace-42" });
  });

  it("logs 4xx as warn and never logs request bodies", async () => {
    const { app, lines, raw } = appWithCapturedLogs();
    const res = await request(app)
      .post("/api/v1/workspace/session")
      .send({ note: "body-secret-content" });
    // Whatever the status, the body content must not appear in any line.
    expect(raw.join("\n")).not.toContain("body-secret-content");
    const line = lines().find((entry) => entry["msg"] === "request completed");
    expect(line?.["status"]).toBe(res.status);
    if (res.status >= 400 && res.status < 500) {
      expect(line?.["level"]).toBe("warn");
    }
  });

  it("logs the stack server-side on 5xx while the response stays opaque", async () => {
    const { app, lines } = appWithCapturedLogs();
    // The probe sits behind the workspace middleware, so bootstrap a
    // session first and reuse its cookie.
    const session = await request(app).post("/api/v1/workspace/session").send({});
    const cookie = session.headers["set-cookie"] as unknown as string[];
    const res = await request(app).get("/api/v1/boom").set("Cookie", cookie);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
    expect(JSON.stringify(res.body)).not.toContain("kaboom");

    const errorLine = lines().find((entry) => entry["msg"] === "unhandled api error");
    expect(errorLine).toMatchObject({ level: "error", method: "GET", path: "/api/v1/boom" });
    const err = errorLine?.["err"] as Record<string, unknown>;
    expect(err["message"]).toBe("kaboom-internal-detail");
    expect(String(err["stack"])).toContain("kaboom-internal-detail");
    expect(errorLine?.["requestId"]).toBe(res.headers["x-request-id"]);
  });
});
