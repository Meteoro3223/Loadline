import { loadEnv } from "./env.js";
import { createApp } from "./app.js";

// Fail fast with a clear message when DATABASE_URL is missing. The repo-root
// `.env` is already loaded by `env.ts` (or by `--env-file-if-exists` flags).
const env = loadEnv();

// Composition root: the only place that reads NODE_ENV to decide cookie flags.
// Demo seeding is on unless SEED_DEMO_DATA disables it (see `env.ts`), so new
// visitors land on the example data; tests build the app without it.
const app = createApp({
  secureCookies: process.env["NODE_ENV"] === "production",
  seedDemoData: env.seedDemoData,
  limits: env.limits,
});

app.listen(env.port);
