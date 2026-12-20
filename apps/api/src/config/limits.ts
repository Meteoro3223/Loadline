// Demo abuse limits (P3-T2). The public demo runs on Railway Free, where
// abuse burns a small monthly credit and a 0.5 GB database volume, so every
// limit here is a hard cap with a generous default for honest use. Values
// come from the environment through `env.ts` and are injected into
// `createApp`; nothing reads `process.env` outside the composition root.

export interface RateLimitConfig {
  // Fixed window length shared by every bucket.
  windowMs: number;
  // General bucket: every /api/v1 request from one IP.
  maxRequests: number;
  // Stricter bucket for POST /workspace/session, which creates a workspace
  // (and seeds demo rows) for a brand-new cookie.
  sessionMaxRequests: number;
  // Stricter bucket for writes (POST/PATCH/DELETE) outside the buckets
  // above.
  writeMaxRequests: number;
  // Strictest bucket for POST /demo/reset, which deletes and re-seeds a
  // whole workspace in one transaction.
  demoResetMaxRequests: number;
}

export interface ApiLimits {
  // JSON body cap in bytes (PLAN section 9: 100 KB).
  bodyLimitBytes: number;
  // Per-workspace quotas (PLAN section 9: 30 courses, 300 tasks). Archived
  // courses and completed tasks count too: they still occupy the database.
  maxCoursesPerWorkspace: number;
  maxTasksPerWorkspace: number;
  // Only trust X-Forwarded-For when the deployment sits behind a known
  // proxy (Railway). Off by default so local runs never believe a spoofed
  // header.
  trustProxy: boolean;
  // `false` disables rate limiting entirely (tests, private deployments).
  rateLimit: RateLimitConfig | false;
}

export type ApiLimitsOverrides = Partial<Omit<ApiLimits, "rateLimit">> & {
  rateLimit?: Partial<RateLimitConfig> | false;
};

export const DEFAULT_API_LIMITS: ApiLimits = {
  bodyLimitBytes: 100 * 1024,
  maxCoursesPerWorkspace: 30,
  maxTasksPerWorkspace: 300,
  trustProxy: false,
  rateLimit: {
    windowMs: 60_000,
    // A person clicking through the demo makes a handful of requests a
    // minute; 300 leaves room for shared IPs (university NAT) while still
    // capping a script hammering the API.
    maxRequests: 300,
    sessionMaxRequests: 20,
    writeMaxRequests: 120,
    demoResetMaxRequests: 5,
  },
};

function assertPositiveInteger(name: string, value: number): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer (got ${value})`);
  }
}

// Merges overrides over the defaults and validates the result, so a bad
// environment value fails fast at startup instead of silently disabling a
// limit.
export function resolveApiLimits(overrides: ApiLimitsOverrides = {}): ApiLimits {
  const rateLimit =
    overrides.rateLimit === false
      ? false
      : {
          ...(DEFAULT_API_LIMITS.rateLimit as RateLimitConfig),
          ...(overrides.rateLimit ?? {}),
        };

  const limits: ApiLimits = {
    bodyLimitBytes: overrides.bodyLimitBytes ?? DEFAULT_API_LIMITS.bodyLimitBytes,
    maxCoursesPerWorkspace:
      overrides.maxCoursesPerWorkspace ?? DEFAULT_API_LIMITS.maxCoursesPerWorkspace,
    maxTasksPerWorkspace: overrides.maxTasksPerWorkspace ?? DEFAULT_API_LIMITS.maxTasksPerWorkspace,
    trustProxy: overrides.trustProxy ?? DEFAULT_API_LIMITS.trustProxy,
    rateLimit,
  };

  assertPositiveInteger("bodyLimitBytes", limits.bodyLimitBytes);
  assertPositiveInteger("maxCoursesPerWorkspace", limits.maxCoursesPerWorkspace);
  assertPositiveInteger("maxTasksPerWorkspace", limits.maxTasksPerWorkspace);
  if (limits.rateLimit !== false) {
    assertPositiveInteger("rateLimit.windowMs", limits.rateLimit.windowMs);
    assertPositiveInteger("rateLimit.maxRequests", limits.rateLimit.maxRequests);
    assertPositiveInteger("rateLimit.sessionMaxRequests", limits.rateLimit.sessionMaxRequests);
    assertPositiveInteger("rateLimit.writeMaxRequests", limits.rateLimit.writeMaxRequests);
    assertPositiveInteger("rateLimit.demoResetMaxRequests", limits.rateLimit.demoResetMaxRequests);
  }

  return limits;
}
