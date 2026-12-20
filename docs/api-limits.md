# API demo limits

The public demo runs on Railway Free (ADR-0010): a small monthly credit and
a 0.5 GB database volume. These limits (P3-T2) keep abuse from burning
either, while staying generous for honest use. Every value is configurable
by environment variable (see `.env.example`); an invalid value falls back
to the default instead of disabling the limit.

## Body size

JSON bodies are capped at `BODY_LIMIT_BYTES` (default 100 KB). Larger
bodies get `413 PAYLOAD_TOO_LARGE` in the common error envelope.

## Per-workspace quotas

Each anonymous workspace may hold at most `MAX_COURSES_PER_WORKSPACE`
courses (default 30) and `MAX_TASKS_PER_WORKSPACE` tasks (default 300).
Archived courses and completed tasks count, because they still occupy the
database. Creating above the quota returns `409 QUOTA_EXCEEDED` with
`details: { resource, limit }` — 409 rather than 429 because the request
conflicts with the workspace's current state and only succeeds after
deleting something, unlike a rate limit that resets with time.

Counts are always scoped by the `workspaceId` from the session cookie, and
the count-plus-create runs under a per-workspace advisory lock so concurrent
creates cannot overshoot. The demo seed and `POST /demo/reset` bypass the
quotas by design: they write a fixed, small data set.

## Rate limiting

Fixed-window, in-memory, per client IP, over `RATE_LIMIT_WINDOW_MS`
(default 60 s). The demo is a single Railway instance, so no shared store
is needed; if it ever scales out, `middleware/rate-limit.ts` is the seam to
replace.

| Bucket     | Applies to                          | Default per window |
| ---------- | ----------------------------------- | ------------------ |
| General    | Every `/api/v1` request             | 300                |
| Session    | `POST /workspace/session`           | 20                 |
| Write      | Other `POST`/`PATCH`/`PUT`/`DELETE` | 120                |
| Demo reset | `POST /demo/reset`                  | 5                  |

Session creation and demo reset are stricter because each writes a whole
workspace worth of rows. A request must pass the general bucket and its
stricter bucket; a rejection consumes neither. Rejections return
`429 RATE_LIMITED` with a `Retry-After` header, and every API response
carries `RateLimit-Limit` / `RateLimit-Remaining` for the deciding bucket.

The client IP comes from Express `req.ip`. `X-Forwarded-For` is only
honoured when `TRUST_PROXY=true`, which the Railway deployment sets because
Railway terminates TLS in front of the app. Anywhere else it stays off, so a
spoofed header cannot mint fresh allowances.

Set `RATE_LIMIT_ENABLED=false` to disable rate limiting (private
deployments); quotas and the body cap stay in force.
