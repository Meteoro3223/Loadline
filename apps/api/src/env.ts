import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_WORKSPACE_CLEANUP } from "./config/cleanup.js";
import { DEFAULT_SESSION_MAX_SEGMENT_MINUTES } from "./config/sessions.js";
import type { WorkspaceCleanupConfig } from "./config/cleanup.js";
import { DEFAULT_API_LIMITS, resolveApiLimits } from "./config/limits.js";
import type { ApiLimits, RateLimitConfig } from "./config/limits.js";
import { parseLogLevel } from "./lib/logger.js";
import type { LogLevel } from "./lib/logger.js";

export { parseLogLevel };
export type { LogLevel };

export const DEFAULT_PORT = 4010;

// Load the repo-root `.env` (two levels above `src/` and `dist/` alike) using
// Node's built-in env-file support. Best effort: a missing file is fine
// because CI and production provide real environment variables instead.
// Existing variables always win, so this never overrides them.
function loadEnvFile(): void {
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    process.loadEnvFile(path.resolve(here, "../../.env"));
  } catch {
    // No `.env` file next to the checkout; `loadEnv()` below fails fast
    // with a clear message when a required variable is missing.
  }
}

loadEnvFile();

export interface ApiEnv {
  port: number;
  databaseUrl: string;
  // Seed new anonymous workspaces with the demo data (P3-T1). On by default
  // for the real server; `createApp` itself defaults it off so tests start
  // from empty workspaces unless they opt in.
  seedDemoData: boolean;
  // True only when NODE_ENV=production. Drives Secure cookies and serving
  // the web build from Express (P3-T4); development uses the Vite proxy.
  isProduction: boolean;
  // Directory with the built web app (`index.html` + assets). Defaults to
  // `apps/web/dist` relative to this file, which resolves the same from
  // `src/` (tsx) and `dist/` (production) and inside the Docker image.
  // `WEB_DIST_PATH` overrides it for non-standard layouts.
  webDistPath: string;
  // Demo abuse limits (P3-T2), resolved from the environment with the
  // defaults in `config/limits.ts`.
  limits: ApiLimits;
  // Structured log verbosity (P3-T8); invalid values fall back to `info`.
  logLevel: LogLevel;
  // Inactive-workspace cleanup (P3-T3), resolved from the environment with
  // the defaults in `config/cleanup.ts`.
  workspaceCleanup: WorkspaceCleanupConfig;
  // Orphan-session cap (P4-T2): an open work segment longer than this many
  // minutes is closed at the cap on next access. See `config/sessions.ts`.
  sessionMaxSegmentMinutes: number;
}

const here = path.dirname(fileURLToPath(import.meta.url));

export function defaultWebDistPath(): string {
  return path.resolve(here, "../../web/dist");
}

export function parseWebDistPath(raw: string | undefined): string {
  if (raw === undefined || raw.trim() === "") {
    return defaultWebDistPath();
  }
  return path.resolve(raw.trim());
}

export function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_PORT;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return DEFAULT_PORT;
  }
  return parsed;
}

// `SEED_DEMO_DATA` is on unless explicitly disabled with false/0/no/off
// (case-insensitive), so the deployed demo seeds new visitors by default and
// a private deployment can turn it off with one variable.
export function parseSeedDemoData(raw: string | undefined): boolean {
  if (raw === undefined) {
    return true;
  }
  return !["false", "0", "no", "off"].includes(raw.trim().toLowerCase());
}

// Positive-integer environment value with a fallback: a typo in a limit
// variable must never silently disable the limit, so anything that is not a
// positive integer keeps the default.
export function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

// `TRUST_PROXY` is off unless explicitly enabled with true/1/yes/on. The
// Railway deployment sets it because Railway terminates TLS in front of the
// app; anywhere else, trusting X-Forwarded-For would let clients spoof the
// IP the rate limiter keys on.
export function parseTrustProxy(raw: string | undefined): boolean {
  if (raw === undefined) {
    return false;
  }
  return ["true", "1", "yes", "on"].includes(raw.trim().toLowerCase());
}

// `RATE_LIMIT_ENABLED` is on unless explicitly disabled, mirroring
// `SEED_DEMO_DATA`.
export function parseRateLimitEnabled(raw: string | undefined): boolean {
  if (raw === undefined) {
    return true;
  }
  return !["false", "0", "no", "off"].includes(raw.trim().toLowerCase());
}

export function parseApiLimits(env: NodeJS.ProcessEnv): ApiLimits {
  const defaults = DEFAULT_API_LIMITS.rateLimit as RateLimitConfig;
  return resolveApiLimits({
    bodyLimitBytes: parsePositiveInt(env["BODY_LIMIT_BYTES"], DEFAULT_API_LIMITS.bodyLimitBytes),
    maxCoursesPerWorkspace: parsePositiveInt(
      env["MAX_COURSES_PER_WORKSPACE"],
      DEFAULT_API_LIMITS.maxCoursesPerWorkspace,
    ),
    maxTasksPerWorkspace: parsePositiveInt(
      env["MAX_TASKS_PER_WORKSPACE"],
      DEFAULT_API_LIMITS.maxTasksPerWorkspace,
    ),
    trustProxy: parseTrustProxy(env["TRUST_PROXY"]),
    rateLimit: parseRateLimitEnabled(env["RATE_LIMIT_ENABLED"])
      ? {
          windowMs: parsePositiveInt(env["RATE_LIMIT_WINDOW_MS"], defaults.windowMs),
          maxRequests: parsePositiveInt(env["RATE_LIMIT_MAX_REQUESTS"], defaults.maxRequests),
          sessionMaxRequests: parsePositiveInt(
            env["RATE_LIMIT_SESSION_MAX_REQUESTS"],
            defaults.sessionMaxRequests,
          ),
          writeMaxRequests: parsePositiveInt(
            env["RATE_LIMIT_WRITE_MAX_REQUESTS"],
            defaults.writeMaxRequests,
          ),
          demoResetMaxRequests: parsePositiveInt(
            env["RATE_LIMIT_DEMO_RESET_MAX_REQUESTS"],
            defaults.demoResetMaxRequests,
          ),
        }
      : false,
  });
}

// `WORKSPACE_CLEANUP_ENABLED` is on unless explicitly disabled, mirroring
// `SEED_DEMO_DATA`. Retention falls back to the default on invalid values so
// a typo never turns into deleting active workspaces.
export function parseWorkspaceCleanup(env: NodeJS.ProcessEnv): WorkspaceCleanupConfig {
  const rawEnabled = env["WORKSPACE_CLEANUP_ENABLED"];
  return {
    enabled:
      rawEnabled === undefined ||
      !["false", "0", "no", "off"].includes(rawEnabled.trim().toLowerCase()),
    retentionDays: parsePositiveInt(
      env["WORKSPACE_RETENTION_DAYS"],
      DEFAULT_WORKSPACE_CLEANUP.retentionDays,
    ),
  };
}

// Fail fast at startup when a required variable is missing. Takes an explicit
// record (defaulting to `process.env`) so tests can inject values without
// mutating the global environment. No zod yet (arrives with P2 validation).
export function loadEnv(env: NodeJS.ProcessEnv = process.env): ApiEnv {
  const databaseUrl = env["DATABASE_URL"];
  if (databaseUrl === undefined || databaseUrl.trim() === "") {
    throw new Error(
      "DATABASE_URL is missing. Copy `.env.example` to `.env` at the repo root (or export DATABASE_URL) and retry.",
    );
  }
  return {
    port: parsePort(env["PORT"]),
    databaseUrl,
    seedDemoData: parseSeedDemoData(env["SEED_DEMO_DATA"]),
    isProduction: env["NODE_ENV"] === "production",
    webDistPath: parseWebDistPath(env["WEB_DIST_PATH"]),
    limits: parseApiLimits(env),
    logLevel: parseLogLevel(env["LOG_LEVEL"]),
    workspaceCleanup: parseWorkspaceCleanup(env),
    sessionMaxSegmentMinutes: parsePositiveInt(
      env["SESSION_MAX_SEGMENT_MINUTES"],
      DEFAULT_SESSION_MAX_SEGMENT_MINUTES,
    ),
  };
}
