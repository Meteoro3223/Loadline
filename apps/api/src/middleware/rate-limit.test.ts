import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { classifyRateLimitBucket, FixedWindowRateLimiter } from "./rate-limit.js";

const T0 = new Date("2030-01-01T00:00:00.000Z");

function at(seconds: number): Date {
  return new Date(T0.getTime() + seconds * 1000);
}

describe("FixedWindowRateLimiter", () => {
  it("allows up to the limit and then rejects with Retry-After", () => {
    const limiter = new FixedWindowRateLimiter(60_000);
    const buckets = [{ name: "general", limit: 3 }];

    expect(limiter.attempt("1.2.3.4", buckets, at(0))).toMatchObject({
      allowed: true,
      remaining: 2,
    });
    expect(limiter.attempt("1.2.3.4", buckets, at(10)).allowed).toBe(true);
    expect(limiter.attempt("1.2.3.4", buckets, at(20))).toMatchObject({
      allowed: true,
      remaining: 0,
    });

    const rejected = limiter.attempt("1.2.3.4", buckets, at(25));
    expect(rejected.allowed).toBe(false);
    expect(rejected.limit).toBe(3);
    expect(rejected.retryAfterSeconds).toBe(35);
  });

  it("resets after the window passes", () => {
    const limiter = new FixedWindowRateLimiter(60_000);
    const buckets = [{ name: "general", limit: 1 }];

    expect(limiter.attempt("1.2.3.4", buckets, at(0)).allowed).toBe(true);
    expect(limiter.attempt("1.2.3.4", buckets, at(59)).allowed).toBe(false);
    expect(limiter.attempt("1.2.3.4", buckets, at(60)).allowed).toBe(true);
  });

  it("tracks IPs independently", () => {
    const limiter = new FixedWindowRateLimiter(60_000);
    const buckets = [{ name: "general", limit: 1 }];

    expect(limiter.attempt("1.2.3.4", buckets, at(0)).allowed).toBe(true);
    expect(limiter.attempt("5.6.7.8", buckets, at(0)).allowed).toBe(true);
    expect(limiter.attempt("1.2.3.4", buckets, at(0)).allowed).toBe(false);
  });

  it("consumes every bucket or none", () => {
    const limiter = new FixedWindowRateLimiter(60_000);
    const general = { name: "general", limit: 10 };
    const write = { name: "write", limit: 1 };

    expect(limiter.attempt("1.2.3.4", [general, write], at(0)).allowed).toBe(true);
    // Rejected by the write bucket: the general bucket must not be charged.
    const rejected = limiter.attempt("1.2.3.4", [general, write], at(1));
    expect(rejected).toMatchObject({ allowed: false, limit: 1 });
    const read = limiter.attempt("1.2.3.4", [general], at(2));
    expect(read).toMatchObject({ allowed: true, remaining: 8 });
  });
});

describe("classifyRateLimitBucket", () => {
  it("puts session creation and demo reset in their own buckets", () => {
    expect(classifyRateLimitBucket("POST", "/workspace/session")).toBe("session");
    expect(classifyRateLimitBucket("POST", "/demo/reset")).toBe("demoReset");
  });

  it("puts other writes in the write bucket and reads in none", () => {
    expect(classifyRateLimitBucket("POST", "/tasks")).toBe("write");
    expect(classifyRateLimitBucket("PATCH", "/courses/abc")).toBe("write");
    expect(classifyRateLimitBucket("DELETE", "/tasks/abc")).toBe("write");
    expect(classifyRateLimitBucket("PUT", "/availability")).toBe("write");
    expect(classifyRateLimitBucket("GET", "/today")).toBeNull();
    expect(classifyRateLimitBucket("GET", "/health")).toBeNull();
  });
});

describe("rate limit middleware through the app", () => {
  function limitedApp(trustProxy = false) {
    let now = T0;
    const app = createApp({
      checkDatabase: (): Promise<void> => Promise.resolve(),
      clock: () => now,
      limits: {
        trustProxy,
        rateLimit: {
          windowMs: 60_000,
          maxRequests: 3,
          sessionMaxRequests: 1,
          writeMaxRequests: 2,
          demoResetMaxRequests: 1,
        },
      },
    });
    return {
      app,
      advance: (seconds: number) => {
        now = at(seconds);
      },
    };
  }

  it("answers 429 with the common envelope and Retry-After", async () => {
    const { app, advance } = limitedApp();

    for (let i = 0; i < 3; i += 1) {
      await request(app).get("/api/v1/health").expect(200);
    }
    advance(15);
    const res = await request(app).get("/api/v1/health").expect(429);

    expect(res.headers["retry-after"]).toBe("45");
    expect(res.headers["ratelimit-limit"]).toBe("3");
    expect(res.headers["ratelimit-remaining"]).toBe("0");
    expect(res.body).toEqual({
      error: { code: "RATE_LIMITED", message: "Too many requests. Please retry later." },
    });

    advance(61);
    await request(app).get("/api/v1/health").expect(200);
  });

  it("limits writes more strictly than reads", async () => {
    const { app } = limitedApp();

    // No cookie: the request still counts, then fails auth with 401.
    await request(app).post("/api/v1/tasks").send({}).expect(401);
    await request(app).post("/api/v1/tasks").send({}).expect(401);
    const res = await request(app).post("/api/v1/tasks").send({}).expect(429);
    expect(res.body.error.code).toBe("RATE_LIMITED");
  });

  it("limits demo reset to its own strict bucket", async () => {
    const { app } = limitedApp();

    await request(app).post("/api/v1/demo/reset").send({}).expect(401);
    await request(app).post("/api/v1/demo/reset").send({}).expect(429);
  });

  it("ignores X-Forwarded-For unless trust proxy is enabled", async () => {
    const untrusted = limitedApp(false);
    for (let i = 0; i < 3; i += 1) {
      await request(untrusted.app)
        .get("/api/v1/health")
        .set("X-Forwarded-For", `10.0.0.${i}`)
        .expect(200);
    }
    // Spoofed headers do not mint fresh allowances.
    await request(untrusted.app)
      .get("/api/v1/health")
      .set("X-Forwarded-For", "10.0.0.99")
      .expect(429);

    const trusted = limitedApp(true);
    for (let i = 0; i < 3; i += 1) {
      await request(trusted.app)
        .get("/api/v1/health")
        .set("X-Forwarded-For", "10.0.0.1")
        .expect(200);
    }
    await request(trusted.app).get("/api/v1/health").set("X-Forwarded-For", "10.0.0.1").expect(429);
    // Behind the Railway proxy, a different forwarded IP is a different client.
    await request(trusted.app).get("/api/v1/health").set("X-Forwarded-For", "10.0.0.2").expect(200);
  });

  it("can be disabled entirely", async () => {
    const app = createApp({
      checkDatabase: (): Promise<void> => Promise.resolve(),
      limits: { rateLimit: false },
    });
    for (let i = 0; i < 10; i += 1) {
      await request(app).get("/api/v1/health").expect(200);
    }
  });

  it("enforces the configured body size limit with 413", async () => {
    const app = createApp({
      checkDatabase: (): Promise<void> => Promise.resolve(),
      limits: { bodyLimitBytes: 64, rateLimit: false },
    });
    const res = await request(app)
      .post("/api/v1/workspace/session")
      .send({ padding: "x".repeat(200) })
      .expect(413);
    expect(res.body).toEqual({
      error: { code: "PAYLOAD_TOO_LARGE", message: "Payload too large" },
    });
  });
});
