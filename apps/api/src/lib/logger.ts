// Minimal structured logger (P3-T8). One JSON object per line: stdout for
// debug/info/warn, stderr for error, which is exactly what Railway's log
// viewer (the only diagnostics window for the public demo) collects. Hand
// rolled on purpose: the surface needed here is tiny and a logging
// dependency would be one more thing to audit for secret leakage.

export type LogLevel = "debug" | "info" | "warn" | "error";

export const DEFAULT_LOG_LEVEL: LogLevel = "info";

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

// `LOG_LEVEL` accepts the four level names (case-insensitive). Anything else
// falls back to the default instead of silencing the demo by typo.
export function parseLogLevel(raw: string | undefined): LogLevel {
  if (raw === undefined) {
    return DEFAULT_LOG_LEVEL;
  }
  const normalized = raw.trim().toLowerCase();
  return normalized === "debug" ||
    normalized === "info" ||
    normalized === "warn" ||
    normalized === "error"
    ? normalized
    : DEFAULT_LOG_LEVEL;
}

export type LogFields = Record<string, unknown>;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  // Bound fields (e.g. requestId) merged into every line from the child.
  child(fields: LogFields): Logger;
}

// Field names that must never reach the logs, at any nesting depth. The
// request logger never reads headers or bodies in the first place; this is
// the second line of defence for anything passed as a field by mistake.
const SENSITIVE_KEY =
  /cookie|authorization|password|passwd|secret|token|api[-_]?key|database[-_]?url|connection[-_]?string/i;

export const REDACTED = "[redacted]";

const MAX_DEPTH = 5;

function sanitizeValue(value: unknown, depth: number): unknown {
  if (value instanceof Error) {
    // Stack included on purpose: 5xx diagnosis needs it, and it only ever
    // goes to the server log, never to the client response.
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (Array.isArray(value)) {
    return depth >= MAX_DEPTH ? "[truncated]" : value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object" && value !== null) {
    if (depth >= MAX_DEPTH) {
      return "[truncated]";
    }
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key) ? REDACTED : sanitizeValue(entry, depth + 1);
    }
    return out;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  return value;
}

export interface LoggerOptions {
  level?: LogLevel;
  // Injectable sink so tests capture lines without touching the console.
  write?: (line: string, level: LogLevel) => void;
  clock?: () => Date;
  baseFields?: LogFields;
}

function defaultWrite(line: string, level: LogLevel): void {
  if (level === "error") {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const minLevel = LEVEL_ORDER[options.level ?? DEFAULT_LOG_LEVEL];
  const write = options.write ?? defaultWrite;
  const clock = options.clock ?? ((): Date => new Date());
  const baseFields = options.baseFields ?? {};

  function log(level: LogLevel, msg: string, fields?: LogFields): void {
    if (LEVEL_ORDER[level] < minLevel) {
      return;
    }
    const merged = sanitizeValue({ ...baseFields, ...fields }, 0) as Record<string, unknown>;
    // Reserved keys win over caller fields so a stray `level`/`msg` field
    // cannot forge the line's identity.
    write(JSON.stringify({ ...merged, time: clock().toISOString(), level, msg }), level);
  }

  return {
    debug: (msg, fields) => log("debug", msg, fields),
    info: (msg, fields) => log("info", msg, fields),
    warn: (msg, fields) => log("warn", msg, fields),
    error: (msg, fields) => log("error", msg, fields),
    child: (fields) =>
      createLogger({
        level: options.level,
        write,
        clock,
        baseFields: { ...baseFields, ...fields },
      }),
  };
}

// Default inside `createApp`: tests stay quiet unless they inject a logger,
// and the composition root (`server.ts`) passes the real one.
export const silentLogger: Logger = createLogger({ write: () => undefined });
