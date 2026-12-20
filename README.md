# Loadline

<p align="center"><img src="apps/web/public/favicon.svg" alt="Loadline logo" width="72" /></p>

**A workload planner that tells you what to do today to hit your deadlines
without overloading yourself — and shows its work.**

Most task apps sort by due date and leave the maths to you. Loadline instead
compares the work you still owe with the time you actually have, ranks your
tasks by that pressure, and explains every position in the ranking. No opaque
AI score: every number on screen can be traced back to a formula you can read
in [`docs/priority-engine.md`](docs/priority-engine.md).

> Named after a ship's load line — the mark that shows how much load it can
> carry safely. Loadline shows whether your week is above or below yours.

## Try the live demo

### 👉 [loadline-production.up.railway.app](https://loadline-production.up.railway.app)

No sign-up: opening the demo creates an anonymous workspace in your browser,
pre-loaded with example courses and tasks dated relative to today, so you can
see every urgency level and the overload warning straight away.

Two honest caveats:

- The demo runs on a free tier that sleeps when idle, so the **first visit
  after a quiet spell can take a while** while the service and database wake
  up. Subsequent visits are fast.
- Demo data is **temporary**: it is tied to a cookie in your browser, and
  workspaces with no activity for 30 days are deleted automatically. You can
  restore the example data or export everything as JSON from the footer at
  any time.

The interface is in Spanish (es-ES); the codebase, docs and commits are in
English.

![Loadline's Today view: tasks ranked by pressure with urgency badges, an overload warning, and a "why this order?" breakdown](docs/images/today.jpg)

## How the engine works

For each pending task, Loadline computes its **pressure**:

```text
pressure = remaining minutes / available minutes before the deadline
```

Available minutes come from your weekly availability (how many minutes you
can realistically work each weekday), counted in your timezone. A pressure
of `0.5` means the task needs half of all the time you have left before it
is due; `1.0` means it needs every minute. Pressure maps to an urgency tier:

| Tier       | Meaning                                           |
| ---------- | ------------------------------------------------- |
| `OVERDUE`  | The deadline has already passed                   |
| `CRITICAL` | Pressure ≥ 1 — it no longer fits in the time left |
| `AT_RISK`  | Pressure ≥ 0.5 — it fits, but with little slack   |
| `ON_TRACK` | Pressure < 0.5 — comfortable for now              |

Tasks are ordered by tier first, then by a score that combines pressure with
the task's importance. The Today view shows the pressure as a percentage and
bar, translates the engine's reasons into plain language, and expands a
"¿Por qué este orden?" ("why this order?") breakdown with the exact numbers
behind each position.

Individually feasible tasks can still be collectively impossible, so the
engine also checks **cumulative overload**: at each deadline, it compares the
total demand due by then against the total capacity available by then. If
demand exceeds capacity, Today warns you with the exact deficit — how many
minutes you are short, and by when — instead of letting you find out too
late.

The full specification, including calendar-day counting, DST handling and
worked examples, is in
[`docs/priority-engine.md`](docs/priority-engine.md). The reasoning behind
the metric is recorded in
[ADR-0005](docs/adr/0005-pressure-as-priority-metric.md).

## Features

- **Today view** — tasks ranked by explained pressure, with urgency badges,
  course colours, reasons in plain language and one-click completion.
- **Courses and tasks** — full CRUD with archiving, filters, importance,
  estimated vs. remaining effort, and deadlines interpreted as wall time in
  the workspace timezone.
- **Weekly availability** — minutes per weekday, with a live weekly total;
  this is what turns deadlines into honest pressure.
- **Overload warning** — cumulative deficit detection across all deadlines,
  with the shortfall in minutes.
- **Anonymous workspaces** — no accounts, no registration. Each browser gets
  an isolated workspace behind an HttpOnly cookie; the server stores only a
  hash of the session secret, and every query is scoped to the workspace.
- **Example data** — new workspaces are seeded with relative-dated demo data
  showing all four tiers; one click restores it.
- **JSON export** — download your whole workspace (courses, tasks,
  availability) as a versioned JSON file, so losing the cookie never means
  losing everything without a copy.
- **Public-demo hardening** — per-workspace quotas, per-IP rate limiting,
  request body caps, structured JSON logging, graceful shutdown and
  automatic cleanup of inactive workspaces, so the free-tier demo survives
  real traffic.

![Loadline's tasks screen: filterable task list with courses, deadlines, remaining effort and completion controls](docs/images/tasks.jpg)

## Architecture

```mermaid
flowchart LR
    subgraph browser["Browser (Spanish UI)"]
        web["apps/web<br/>React + TypeScript + Vite + Tailwind<br/>React Router · TanStack Query"]
    end
    subgraph server["Express server (one Docker image)"]
        api["apps/api<br/>routes → controllers → services → repositories"]
        core["packages/core<br/>pure priority engine, no I/O"]
        shared["packages/shared<br/>Zod schemas + DTOs"]
    end
    db[("PostgreSQL<br/>via Prisma")]

    web -->|"typed client, /api/v1"| api
    api --> core
    api --> shared
    web -.->|"schemas + types"| shared
    api --> db
```

A pnpm monorepo with strict dependency rules:

| Package           | Role                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `apps/web`        | React SPA; never recomputes rankings — the API is the source of truth.                     |
| `apps/api`        | Express API under `/api/v1`; layered routes → services → repositories.                     |
| `packages/core`   | Pure domain logic (pressure, ranking, overload); imports nothing, no I/O, clock passed in. |
| `packages/shared` | Zod schemas and DTO types shared by API and web, validated at the edge.                    |

In production a single Docker image serves both the API and the built web
app; migrations run before the server starts. Deployment details — including
how the free Railway demo is wired — are in
[`docs/deployment.md`](docs/deployment.md).

## Run it locally

Prerequisites:

- Node `24` (see `.nvmrc`)
- pnpm `11.9.0` (see `packageManager` in `package.json`)
- Docker, for the Postgres container

```sh
cp .env.example .env
pnpm install
pnpm db:up        # start Postgres in Docker
pnpm db:migrate   # apply Prisma migrations
pnpm dev          # API + web with hot reload
```

The API serves `GET /api/v1/health` (reports `db: up` when Postgres is
reachable) and the web app proxies `/api` to it during development. New
workspaces are seeded with the demo data unless `SEED_DEMO_DATA=false` in
`.env`.

Other scripts:

```sh
pnpm check   # format check + lint + typecheck + full test suite
pnpm build   # production build of every package
pnpm test    # tests only (prepares the test database first)
pnpm format  # rewrite files with Prettier
```

## Engineering notes

- **Deterministic core.** The engine never reads the clock or does I/O;
  `now` is a parameter, so ranking is fully reproducible and testable.
- **Tests that mean something.** Golden scenarios for the engine (including
  the exact overload deficit), property tests (determinism, input-order
  independence, monotonicity), Europe/Madrid DST transitions, and API
  integration tests against a **real Postgres** in CI — including proof that
  one workspace cannot read, update or delete another's data. The database
  is never mocked.
- **Decisions on record.** Structural choices live as ADRs in
  [`docs/adr/`](docs/adr/) — from the pure-core split and pressure metric to
  anonymous sessions and the free-tier deployment provider.
- **Demo limits are documented**, not hidden: quotas, rate limits and
  retention are spelled out in [`docs/api-limits.md`](docs/api-limits.md).

## Roadmap

Loadline is a portfolio project under active development. Planned future
phases — time tracking, a planner that allocates work across days, accounts —
are described in [`PLAN.md`](PLAN.md), which is the project's source of
truth. Nothing in the roadmap is in the demo yet.

## Documentation

- [Priority engine](docs/priority-engine.md) — pressure, tiers, ordering, overload and worked examples.
- [Data model](docs/data-model.md) — entities, invariants and isolation rules.
- [Deployment](docs/deployment.md) — Docker image, Railway Free setup and what to expect from the free plan.
- [API limits](docs/api-limits.md) — quotas, rate limiting and workspace retention.
- [Architecture decisions](docs/adr/) — ADRs 0001–0010.
- [`PLAN.md`](PLAN.md) — scope, phases and task history.
- [`AGENTS.md`](AGENTS.md) — working conventions for AI coding agents on this repo.
