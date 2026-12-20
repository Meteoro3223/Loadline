# Deployment

Loadline deploys as **one Docker image** (Express serving the API and the
built web app) plus a **Postgres** database. The demo runs on Railway Free
(ADR-0010, PLAN D15): no credit card, $5 of usage credit per month, and the
app and database sleep after 5–10 minutes without traffic, waking on the
next request. Nothing in the code is Railway-specific — the app only reads
`PORT` and `DATABASE_URL` — so any Docker host works the same way.

## How the image works

- `Dockerfile` (multi-stage): installs with the frozen pnpm lockfile,
  generates the Prisma client, builds `core`, `shared`, `web` and `api`,
  extracts a production-only deploy tree with `pnpm deploy --prod`, and
  copies that plus the web build into a small Alpine runtime running as
  the non-root `node` user.
- `scripts/start-production.sh` runs `prisma migrate deploy` before starting
  the server. If a migration fails, the process exits instead of serving
  traffic against an unexpected schema.
- With `NODE_ENV=production` (set in the image) cookies are `Secure` and
  Express serves `apps/web/dist`: hashed assets are cached immutably,
  `index.html` is never cached, client-side routes fall back to the SPA and
  `/api/*` is never captured. `WEB_DIST_PATH` can override the location (the image sets it to
  `/app/web-dist`).
- The service settings live in the Railway panel, not in config-as-code:
  Railway deprecated `railway.json` for new services, so the builder,
  healthcheck and watch paths below are panel settings. The image `CMD`
  already runs the production start script, so no start command is set.

## Deploying on Railway

1. Create a Railway account (GitHub sign-in is enough; no card for Free).
2. **New project → Deploy from GitHub repo** and pick this repository.
   Railway detects the monorepo and creates one service per package
   (`@loadline/api`, `@loadline/web`) with its own builder — that is not
   the deployment shape. Keep a single service and configure it in the
   panel: builder **Dockerfile** with path `/Dockerfile`, root directory
   empty, no custom build or start command, watch paths `/**`,
   healthcheck path `/api/v1/health` (timeout 120 s), restart on failure.
   Delete the extra package service.
3. In the project, **New → Database → PostgreSQL**. This creates the
   one-click Postgres with a 0.5 GB volume.
4. On the app service, set variables:
   - `DATABASE_URL` — reference the Postgres service variable
     (`${{Postgres.DATABASE_URL}}`) instead of pasting a value.
   - `NODE_ENV=production` (already set in the image; harmless to repeat).
   - `SEED_DEMO_DATA=true` (default; set to `false` for empty workspaces).
   - `TRUST_PROXY=true` so the rate limiter (P3-T2) keys on the real client
     IP behind Railway's proxy instead of the proxy's address.
   - Do **not** set `PORT`: Railway injects it and the app reads it.
5. **Settings → Networking → Generate domain** to get the public HTTPS URL.
6. Deploy. The first boot applies migrations, then the healthcheck on
   `/api/v1/health` must pass before traffic is routed.

## What to expect from the free plan

- **Cold starts.** After an idle spell the first visit waits while the
  service and database wake. That is the accepted trade-off for a free,
  cardless demo (ADR-0010); the README says so plainly.
- **Credit.** Sleeping is what makes the $5 monthly credit last. If it ever
  runs out, services stop until the next cycle — with no card on file there
  are no surprise charges.
- **Trial vs Free.** New accounts start with a 30-day trial grant; check the
  demo again once the account settles onto the Free plan proper.
- **Data.** Each visitor gets an anonymous workspace seeded with example
  data, tied to their browser cookie. Inactive workspaces are cleaned up
  (P3-T3) and quotas/rate limiting (P3-T2) protect the 0.5 GB volume.

## Verifying a deploy

1. Open the public URL: the Today view loads with the seeded example data.
2. `GET /api/v1/health` returns `{"status":"ok","db":"up"}`.
3. Create a task, reload, and confirm it persists (same browser).
4. Check the deploy logs: migrations applied, then a JSON line with
   `"msg":"server listening"` and `"mode":"production"`.

## Reading the logs

The API logs one JSON object per line (P3-T8), so Railway's log viewer can
be filtered by text: `"level":"error"` for failures, `"msg":"request
completed"` for traffic (method, path without query string, status,
`durationMs`, `requestId`), and `"msg":"shutdown started"` /
`"shutdown complete"` around redeploys and sleep. Every response carries
the same id in its `X-Request-Id` header, which makes a user report
traceable to one log line. Cookies, authorization headers, bodies and
secrets are never logged; 5xx stack traces appear only in the server log,
never in the client response. Verbosity is `LOG_LEVEL`
(`debug`/`info`/`warn`/`error`, default `info`); set `debug` only while
investigating, since log volume counts against the free credit. A burst of
`429` request lines means the rate limiter (P3-T2) is doing its job; a
`"health check database probe failed"` warning usually means Postgres is
still waking up.

## Running the production build locally

```bash
pnpm install
pnpm build
DATABASE_URL=postgresql://… NODE_ENV=production PORT=8080 \
  sh scripts/start-production.sh
```

Without Docker this needs a reachable Postgres for migrations; the static
serving and health endpoint can still be smoke-tested against a dummy
`DATABASE_URL` by starting `node apps/api/dist/server.js` directly, where
health reports `degraded` until the database answers.
