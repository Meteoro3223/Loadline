import type { RequestHandler } from "express";
import type { RateLimitConfig } from "../config/limits.js";
import { RateLimitError } from "../errors.js";

// In-memory fixed-window rate limiting (P3-T2). Deliberately dependency-free
// and per-process: the demo runs as a single Railway instance, so a shared
// store would be complexity without a payoff. If the demo ever scales to
// several instances, this is the seam to replace.

export interface RateLimitBucket {
  // Bucket name, part of the counter key so buckets never share counts.
  name: string;
  limit: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  // Limit of the bucket that decided the outcome (the rejected one, or the
  // general bucket when allowed).
  limit: number;
  remaining: number;
  // Seconds until the current window resets; 0 when allowed.
  retryAfterSeconds: number;
}

interface WindowCounter {
  count: number;
  resetAtMs: number;
}

// Above this many tracked keys, expired windows are swept on the next
// request so a flood of distinct IPs cannot grow the map without bound.
const SWEEP_THRESHOLD = 10_000;

export class FixedWindowRateLimiter {
  private readonly counters = new Map<string, WindowCounter>();

  constructor(private readonly windowMs: number) {}

  // Atomically (single-threaded) checks every bucket for one key: either
  // all buckets consume one hit, or none does. A request rejected by the
  // strict bucket must not also burn the general allowance, and vice versa.
  attempt(key: string, buckets: readonly RateLimitBucket[], now: Date): RateLimitDecision {
    const nowMs = now.getTime();
    if (this.counters.size > SWEEP_THRESHOLD) {
      this.sweep(nowMs);
    }

    const entries = buckets.map((bucket) => ({
      bucket,
      counter: this.counterFor(`${bucket.name}:${key}`, nowMs),
    }));

    const rejected = entries.find(({ bucket, counter }) => counter.count >= bucket.limit);
    if (rejected !== undefined) {
      return {
        allowed: false,
        limit: rejected.bucket.limit,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((rejected.counter.resetAtMs - nowMs) / 1000)),
      };
    }

    for (const { counter } of entries) {
      counter.count += 1;
    }
    const general = entries[0];
    if (general === undefined) {
      return { allowed: true, limit: 0, remaining: 0, retryAfterSeconds: 0 };
    }
    return {
      allowed: true,
      limit: general.bucket.limit,
      remaining: general.bucket.limit - general.counter.count,
      retryAfterSeconds: 0,
    };
  }

  private counterFor(key: string, nowMs: number): WindowCounter {
    const existing = this.counters.get(key);
    if (existing !== undefined && existing.resetAtMs > nowMs) {
      return existing;
    }
    const fresh: WindowCounter = { count: 0, resetAtMs: nowMs + this.windowMs };
    this.counters.set(key, fresh);
    return fresh;
  }

  private sweep(nowMs: number): void {
    for (const [key, counter] of this.counters) {
      if (counter.resetAtMs <= nowMs) {
        this.counters.delete(key);
      }
    }
  }
}

export type RateLimitBucketName = "session" | "demoReset" | "write";

// Which stricter bucket a request falls into, on top of the general one.
// `path` is relative to the /api/v1 mount point. Reads only hit the general
// bucket; session creation and demo reset get their own because both write
// a whole workspace worth of rows.
export function classifyRateLimitBucket(method: string, path: string): RateLimitBucketName | null {
  if (method === "POST" && path === "/workspace/session") {
    return "session";
  }
  if (method === "POST" && path === "/demo/reset") {
    return "demoReset";
  }
  if (method === "POST" || method === "PATCH" || method === "DELETE" || method === "PUT") {
    return "write";
  }
  return null;
}

function bucketsFor(config: RateLimitConfig, method: string, path: string): RateLimitBucket[] {
  const buckets: RateLimitBucket[] = [{ name: "general", limit: config.maxRequests }];
  const stricter = classifyRateLimitBucket(method, path);
  if (stricter === "session") {
    buckets.push({ name: "session", limit: config.sessionMaxRequests });
  } else if (stricter === "demoReset") {
    buckets.push({ name: "demo-reset", limit: config.demoResetMaxRequests });
  } else if (stricter === "write") {
    buckets.push({ name: "write", limit: config.writeMaxRequests });
  }
  return buckets;
}

export interface RateLimitMiddlewareOptions {
  config: RateLimitConfig;
  // Injected clock so tests advance the window without sleeping.
  clock: () => Date;
}

// Mounted on /api/v1 before the router. The client IP comes from Express
// (`req.ip`), which only honours X-Forwarded-For when `trust proxy` was
// enabled from the environment (Railway); locally the socket address wins
// and a spoofed header changes nothing.
export function createRateLimitMiddleware(options: RateLimitMiddlewareOptions): RequestHandler {
  const limiter = new FixedWindowRateLimiter(options.config.windowMs);

  return (req, res, next) => {
    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
    const decision = limiter.attempt(
      ip,
      bucketsFor(options.config, req.method, req.path),
      options.clock(),
    );

    res.setHeader("RateLimit-Limit", String(decision.limit));
    res.setHeader("RateLimit-Remaining", String(decision.remaining));

    if (!decision.allowed) {
      next(new RateLimitError(decision.retryAfterSeconds));
      return;
    }
    next();
  };
}
