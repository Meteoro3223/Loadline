import { loadEnv } from "./env.js";
import { createApp } from "./app.js";

// Fail fast with a clear message when DATABASE_URL is missing. The repo-root
// `.env` is already loaded by `env.ts` (or by `--env-file-if-exists` flags).
const env = loadEnv();

// Composition root: the only place that reads the environment to decide
// cookie flags and static serving. In production (NODE_ENV=production, set
// by the Docker image and Railway) cookies are Secure and Express serves
// the built web app; in development Vite serves the web and proxies /api.
// Demo seeding is on unless SEED_DEMO_DATA disables it (see `env.ts`), so
// new visitors land on the example data; tests build the app without it.
const app = createApp({
  secureCookies: env.isProduction,
  seedDemoData: env.seedDemoData,
  webDistPath: env.isProduction ? env.webDistPath : undefined,
  limits: env.limits,
});

app.listen(env.port, () => {
  process.stdout.write(
    `Loadline API listening on port ${env.port} (${env.isProduction ? "production" : "development"})\n`,
  );
});
