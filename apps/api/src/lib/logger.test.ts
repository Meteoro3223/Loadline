import { describe, expect, it } from "vitest";
import { createLogger, parseLogLevel, REDACTED } from "./logger.js";
import type { LogLevel } from "./logger.js";

function capture(level?: LogLevel): {
  lines: () => Record<string, unknown>[];
  raw: string[];
  logger: ReturnType<typeof createLogger>;
} {
  const raw: string[] = [];
  const logger = createLogger({
    level,
    write: (line) => raw.push(line),
    clock: () => new Date("2026-12-20T17:00:00.000Z"),
  });
  return {
    raw,
    logger,
    lines: () => raw.map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe("parseLogLevel", () => {
  it("defaults to info and accepts the four levels case-insensitively", () => {
    expect(parseLogLevel(undefined)).toBe("info");
    expect(parseLogLevel("debug")).toBe("debug");
    expect(parseLogLevel(" WARN ")).toBe("warn");
    expect(parseLogLevel("error")).toBe("error");
  });

  it("falls back to info for invalid values instead of silencing logs", () => {
    expect(parseLogLevel("verbose")).toBe("info");
    expect(parseLogLevel("")).toBe("info");
    expect(parseLogLevel("off")).toBe("info");
  });
});

describe("createLogger", () => {
  it("writes one JSON line with time, level, msg and fields", () => {
    const { lines, logger } = capture();
    logger.info("server listening", { port: 4010, mode: "production" });
    expect(lines()).toEqual([
      {
        port: 4010,
        mode: "production",
        time: "2026-12-20T17:00:00.000Z",
        level: "info",
        msg: "server listening",
      },
    ]);
  });

  it("filters below the configured level", () => {
    const { lines, logger } = capture("warn");
    logger.debug("d");
    logger.info("i");
    logger.warn("w");
    logger.error("e");
    expect(lines().map((line) => line["msg"])).toEqual(["w", "e"]);
  });

  it("redacts sensitive keys at any depth", () => {
    const { lines, raw, logger } = capture();
    logger.info("request completed", {
      cookie: "loadline_session=super-secret",
      headers: { authorization: "Bearer abc", "x-request-id": "req-1" },
      nested: [{ password: "hunter2", databaseUrl: "postgresql://u:p@host/db" }],
    });
    expect(raw.join("\n")).not.toContain("super-secret");
    expect(raw.join("\n")).not.toContain("Bearer abc");
    expect(raw.join("\n")).not.toContain("hunter2");
    expect(lines()[0]).toMatchObject({
      cookie: REDACTED,
      headers: { authorization: REDACTED, "x-request-id": "req-1" },
      nested: [{ password: REDACTED, databaseUrl: REDACTED }],
    });
  });

  it("serializes errors with name, message and stack", () => {
    const { lines, logger } = capture();
    logger.error("unhandled api error", { err: new Error("boom") });
    const err = lines()[0]?.["err"] as Record<string, unknown>;
    expect(err["name"]).toBe("Error");
    expect(err["message"]).toBe("boom");
    expect(String(err["stack"])).toContain("boom");
  });

  it("reserved keys cannot be forged by caller fields", () => {
    const { lines, logger } = capture();
    logger.info("real", { level: "error", msg: "fake", time: "yesterday" });
    expect(lines()[0]).toMatchObject({
      level: "info",
      msg: "real",
      time: "2026-12-20T17:00:00.000Z",
    });
  });

  it("child loggers merge bound fields", () => {
    const { lines, logger } = capture();
    logger.child({ requestId: "req-9" }).warn("slow", { durationMs: 900 });
    expect(lines()[0]).toMatchObject({ requestId: "req-9", durationMs: 900, level: "warn" });
  });
});
