export interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

// Typed error base for the central error handler. Anything that is not an
// `ApiError` is treated as an unexpected failure and never leaks its message
// to the client.
export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = "Authentication required") {
    super(401, "UNAUTHENTICATED", message);
  }
}

export interface ValidationIssue {
  path: string;
  message: string;
}

// Zod failures at the edge. `details` carries one entry per issue so the web
// app can point at the offending field; messages come from the shared schemas.
export class ValidationError extends ApiError {
  constructor(issues: ValidationIssue[]) {
    super(400, "VALIDATION_ERROR", "Request validation failed", issues);
  }
}

// A missing row and a row owned by another workspace are indistinguishable:
// both are this error, so ids cannot be probed across workspaces.
export class NotFoundError extends ApiError {
  constructor(resource: string) {
    super(404, "NOT_FOUND", `${resource} not found`);
  }
}

export class InvalidJsonError extends ApiError {
  constructor() {
    super(400, "INVALID_JSON", "Malformed JSON body");
  }
}

export class PayloadTooLargeError extends ApiError {
  constructor() {
    super(413, "PAYLOAD_TOO_LARGE", "Payload too large");
  }
}

// Per-workspace quota reached (P3-T2). 409, not 429: the request conflicts
// with the workspace's current state and retrying unchanged will keep
// failing until something is deleted, unlike a rate limit that resets with
// time. `details` carries the resource and limit so the UI can explain it.
export class QuotaExceededError extends ApiError {
  constructor(resource: "courses" | "tasks", limit: number) {
    super(
      409,
      "QUOTA_EXCEEDED",
      `Workspace ${resource} quota exceeded (limit ${limit}). Delete some ${resource} and try again.`,
      { resource, limit },
    );
  }
}

// State conflict (P4-T1): the request is well-formed but the resource is in
// the wrong state for it, e.g. starting a session while one is already open
// (`SESSION_ALREADY_ACTIVE`, with the open session DTO in `details.session`
// so the client can show what is running) or pausing a paused session.
export class ConflictError extends ApiError {
  constructor(code: string, message: string, details?: unknown) {
    super(409, code, message, details);
  }
}

// Rate limit hit (P3-T2). The central handler turns `retryAfterSeconds`
// into the `Retry-After` header.
export class RateLimitError extends ApiError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(429, "RATE_LIMITED", "Too many requests. Please retry later.");
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

// body-parser reports its failures through a `type` property. We do not import
// body-parser (or its types) directly, so this guard recognises only the two
// failures we translate and treats everything else as unexpected.
export type BodyParserErrorType = "entity.parse.failed" | "entity.too.large";

export function getBodyParserErrorType(error: unknown): BodyParserErrorType | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }

  const type = (error as { type?: unknown }).type;
  if (type === "entity.parse.failed" || type === "entity.too.large") {
    return type;
  }

  return null;
}

export function apiErrorBody(error: ApiError): ErrorBody {
  return {
    error: {
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
    },
  };
}
