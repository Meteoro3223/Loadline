# ADR-0010: Deployment provider — Railway Free

## Status

Accepted (2026-12-19).

## Context

Loadline is a portfolio project. Phase 3 needs a public demo anyone can open
without registering: one deployable unit (Express serving the web build, D9)
plus managed Postgres, HTTPS and `Secure` cookies, at zero cost and without
administering a server. The owner explicitly does not want server management
or running costs; the demo only has to work as a demonstration.

Options considered (free tiers as published in December 2026):

1. **Railway Free.** $0/month, no credit card, $5 of usage credit every month
   (raised from $1 on 2026-12-03), one project with up to three services,
   one-click Postgres with a 0.5 GB volume. Services and the database sleep
   after 5-10 minutes without outbound traffic and wake on the next request,
   keeping their data. If the monthly credit runs out, services stop until
   the next cycle.
2. **Northflank Sandbox.** The best demo experience: always on, no sleeping,
   two services and one database within a $20/month resource allowance that
   this app would fit. Rejected because it requires a payment method to
   create resources, with pay-as-you-go beyond the allowance — exactly the
   cost risk the owner wants to avoid. A security incident exposing stored
   secrets (October 2026, reported resolved in November 2026) also counted
   against it.
3. **Render Free + Neon Free.** No card, and Neon's Postgres is permanent
   (1 GB, 100 CU-hours/month, wakes in hundreds of milliseconds). Rejected
   because Render's free web service sleeps after 15 idle minutes and takes
   about a minute to wake behind a loading page — the worst first impression
   for a portfolio link — and Render's own free Postgres expires after
   30 days, forcing the two-provider split.
4. **Koyeb.** Closed its free plan to new sign-ups in February 2026 after the
   Mistral AI acquisition and requires a card. Not available.
5. **Data only on the device (no server).** Static hosting plus browser
   storage would cost nothing and never sleep, but it throws away the API,
   Postgres, workspace isolation and deployment story that make the project
   worth showing as full-stack work. Kept as a fallback if free hosting
   disappears; the pure engine in `packages/core` would carry over.

## Decision

Deploy the demo on **Railway Free**: the single Express service (API + web
build) and a one-click Postgres in the same project, using the monthly $5
usage credit and no credit card. The owner chose this on 2026-12-19,
preferring zero payment-method risk over an always-awake demo.

## Consequences

- First visit after an idle spell pays a cold start while the service and
  database wake. Acceptable for a portfolio demo; the README (P3-T6) should
  say so plainly.
- Sleeping is what makes the credit last: an idle demo consumes almost
  nothing, so $5/month should cover portfolio-level traffic. If credit runs
  out, the demo pauses until the next cycle rather than billing anyone —
  there is no card on file, so surprise charges are impossible.
- The database volume is capped at 0.5 GB. Demo workspaces are small and
  inactive ones are cleaned up (P3-T3); quotas and rate limiting (P3-T2)
  keep abuse from filling it.
- Trial accounts get a separate one-time $5 grant for 30 days with higher
  limits; the deployment must be checked once it settles onto the Free plan
  proper (P3-T5).
- Nothing in the code is Railway-specific: the app reads `PORT` and
  `DATABASE_URL`, so moving to Northflank, Render+Neon or a paid plan later
  is a redeploy, not a rewrite. This ADR can be superseded if free-tier
  terms change.
- Demo data is seeded per anonymous workspace (P3-T1) and can be restored
  from the UI, so a visitor who mangles their copy never needs support.
