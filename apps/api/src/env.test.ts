import { describe, expect, it } from "vitest";
import { DEFAULT_WORKSPACE_CLEANUP } from "./config/cleanup.js";
import { DEFAULT_API_LIMITS } from "./config/limits.js";
import {
  DEFAULT_PORT,
  defaultWebDistPath,
  loadEnv,
  parseApiLimits,
  parsePort,
  parsePositiveInt,
  parseRateLimitEnabled,
  parseSeedDemoData,
  parseLogLevel,
  parseTrustProxy,
  parseWorkspaceCleanup,
  parseWebDistPath,
} from "./env.js";

describe("parsePort", () => {
  it("falls back to the default when unset or blank", () => {
    expect(parsePort(undefined)).toBe(DEFAULT_PORT);
    expect(parsePort("")).toBe(DEFAULT_PORT);
    expect(parsePort("   ")).toBe(DEFAULT_PORT);
  });

  it("parses a valid port", () => {
    expect(parsePort("4010")).toBe(4010);
    expect(parsePort("3000")).toBe(3000);
  });

  it("falls back to the default for invalid ports", () => {
    expect(parsePort("abc")).toBe(DEFAULT_PORT);
    expect(parsePort("3.5")).toBe(DEFAULT_PORT);
    expect(parsePort("-1")).toBe(DEFAULT_PORT);
    expect(parsePort("0")).toBe(DEFAULT_PORT);
  });
});

describe("loadEnv", () => {
  const databaseUrl = "postgresql://loadline:loadline_dev@localhost:5432/loadline_dev";

  it("returns the port and database URL", () => {
    expect(loadEnv({ DATABASE_URL: databaseUrl, PORT: "3000" })).toEqual({
      port: 3000,
      databaseUrl,
      seedDemoData: true,
      isProduction: false,
      webDistPath: defaultWebDistPath(),
      limits: DEFAULT_API_LIMITS,
      logLevel: "info",
      workspaceCleanup: DEFAULT_WORKSPACE_CLEANUP,
      sessionMaxSegmentMinutes: 720,
    });
  });

  it("defaults the port when PORT is missing", () => {
    expect(loadEnv({ DATABASE_URL: databaseUrl })).toEqual({
      port: DEFAULT_PORT,
      databaseUrl,
      seedDemoData: true,
      isProduction: false,
      webDistPath: defaultWebDistPath(),
      limits: DEFAULT_API_LIMITS,
      logLevel: "info",
      workspaceCleanup: DEFAULT_WORKSPACE_CLEANUP,
      sessionMaxSegmentMinutes: 720,
    });
  });

  it("throws a clear error when DATABASE_URL is missing", () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL is missing/);
  });

  it("throws when DATABASE_URL is blank", () => {
    expect(() => loadEnv({ DATABASE_URL: "   " })).toThrow(/DATABASE_URL is missing/);
  });
});

describe("parseSeedDemoData", () => {
  it("defaults to on for the deployed demo", () => {
    expect(parseSeedDemoData(undefined)).toBe(true);
    expect(parseSeedDemoData("true")).toBe(true);
    expect(parseSeedDemoData("1")).toBe(true);
  });

  it("only explicit false-like values turn it off", () => {
    expect(parseSeedDemoData("false")).toBe(false);
    expect(parseSeedDemoData("0")).toBe(false);
    expect(parseSeedDemoData(" No ")).toBe(false);
    expect(parseSeedDemoData("OFF")).toBe(false);
  });

  it("flows through loadEnv", () => {
    const databaseUrl = "postgresql://loadline:loadline_dev@localhost:5432/loadline_dev";
    expect(loadEnv({ DATABASE_URL: databaseUrl, SEED_DEMO_DATA: "false" }).seedDemoData).toBe(
      false,
    );
  });
});

describe("production settings (P3-T4)", () => {
  const databaseUrl = "postgresql://loadline:loadline_dev@localhost:5432/loadline_dev";

  it("is production only when NODE_ENV=production", () => {
    expect(loadEnv({ DATABASE_URL: databaseUrl, NODE_ENV: "production" }).isProduction).toBe(true);
    expect(loadEnv({ DATABASE_URL: databaseUrl, NODE_ENV: "development" }).isProduction).toBe(
      false,
    );
    expect(loadEnv({ DATABASE_URL: databaseUrl }).isProduction).toBe(false);
  });

  it("defaults the web dist path next to the web app", () => {
    expect(defaultWebDistPath().endsWith("apps/web/dist")).toBe(true);
    expect(parseWebDistPath(undefined)).toBe(defaultWebDistPath());
    expect(parseWebDistPath("  ")).toBe(defaultWebDistPath());
  });

  it("honours WEB_DIST_PATH through loadEnv", () => {
    const env = loadEnv({ DATABASE_URL: databaseUrl, WEB_DIST_PATH: "/srv/loadline/web" });
    expect(env.webDistPath).toBe("/srv/loadline/web");
  });
});

describe("demo limits from the environment (P3-T2)", () => {
  it("defaults to the PLAN quotas and a 100 KB body cap", () => {
    const limits = parseApiLimits({});
    expect(limits.bodyLimitBytes).toBe(100 * 1024);
    expect(limits.maxCoursesPerWorkspace).toBe(30);
    expect(limits.maxTasksPerWorkspace).toBe(300);
    expect(limits.trustProxy).toBe(false);
    expect(limits.rateLimit).toMatchObject({
      windowMs: 60_000,
      maxRequests: 300,
      sessionMaxRequests: 20,
      writeMaxRequests: 120,
      demoResetMaxRequests: 5,
    });
  });

  it("reads overrides from the environment", () => {
    const limits = parseApiLimits({
      BODY_LIMIT_BYTES: "2048",
      MAX_COURSES_PER_WORKSPACE: "5",
      MAX_TASKS_PER_WORKSPACE: "50",
      TRUST_PROXY: "true",
      RATE_LIMIT_MAX_REQUESTS: "60",
      RATE_LIMIT_DEMO_RESET_MAX_REQUESTS: "2",
    });
    expect(limits.bodyLimitBytes).toBe(2048);
    expect(limits.maxCoursesPerWorkspace).toBe(5);
    expect(limits.maxTasksPerWorkspace).toBe(50);
    expect(limits.trustProxy).toBe(true);
    expect(limits.rateLimit).toMatchObject({ maxRequests: 60, demoResetMaxRequests: 2 });
  });

  it("keeps defaults for invalid values instead of disabling a limit", () => {
    expect(parsePositiveInt("abc", 7)).toBe(7);
    expect(parsePositiveInt("0", 7)).toBe(7);
    expect(parsePositiveInt("-3", 7)).toBe(7);
    expect(parsePositiveInt("2.5", 7)).toBe(7);
    expect(parsePositiveInt("42", 7)).toBe(42);
    const limits = parseApiLimits({ MAX_TASKS_PER_WORKSPACE: "many" });
    expect(limits.maxTasksPerWorkspace).toBe(300);
  });

  it("only trusts the proxy when explicitly enabled", () => {
    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy("false")).toBe(false);
    expect(parseTrustProxy("1")).toBe(true);
    expect(parseTrustProxy(" YES ")).toBe(true);
  });

  it("can disable rate limiting explicitly", () => {
    expect(parseRateLimitEnabled(undefined)).toBe(true);
    expect(parseRateLimitEnabled("off")).toBe(false);
    expect(parseApiLimits({ RATE_LIMIT_ENABLED: "false" }).rateLimit).toBe(false);
  });
});

describe("parseLogLevel (P3-T8)", () => {
  it("defaults to info, accepts levels and falls back on typos", () => {
    expect(parseLogLevel(undefined)).toBe("info");
    expect(parseLogLevel("debug")).toBe("debug");
    expect(parseLogLevel("ERROR")).toBe("error");
    expect(parseLogLevel("verbose")).toBe("info");
  });

  it("flows through loadEnv", () => {
    const databaseUrl = "postgresql://loadline:loadline_dev@localhost:5432/loadline_dev";
    expect(loadEnv({ DATABASE_URL: databaseUrl, LOG_LEVEL: "warn" }).logLevel).toBe("warn");
    expect(loadEnv({ DATABASE_URL: databaseUrl, LOG_LEVEL: "nope" }).logLevel).toBe("info");
  });
});

describe("workspace cleanup from the environment (P3-T3)", () => {
  it("defaults to enabled with 30 days of retention", () => {
    expect(parseWorkspaceCleanup({})).toEqual({ enabled: true, retentionDays: 30 });
  });

  it("reads overrides and can be disabled explicitly", () => {
    expect(
      parseWorkspaceCleanup({ WORKSPACE_CLEANUP_ENABLED: "off", WORKSPACE_RETENTION_DAYS: "90" }),
    ).toEqual({ enabled: false, retentionDays: 90 });
  });

  it("keeps the default retention for invalid values", () => {
    expect(parseWorkspaceCleanup({ WORKSPACE_RETENTION_DAYS: "0" }).retentionDays).toBe(30);
    expect(parseWorkspaceCleanup({ WORKSPACE_RETENTION_DAYS: "soon" }).retentionDays).toBe(30);
  });
});
