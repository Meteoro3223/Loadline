import { createApp } from "./app.js";
import { prisma } from "./db.js";
import { loadEnv } from "./env.js";
import { createLogger } from "./lib/logger.js";
import { WorkspaceRepository } from "./repositories/workspace.repository.js";
import { WorkspaceCleanupService } from "./services/workspace-cleanup.service.js";
import { startWorkspaceCleanupScheduler } from "./services/workspace-cleanup-scheduler.js";
import { createGracefulShutdown, registerShutdownHandlers } from "./shutdown.js";

// Fail fast with a clear message when DATABASE_URL is missing. The repo-root
// `.env` is already loaded by `env.ts` (or by `--env-file-if-exists` flags).
const env = loadEnv();

// Structured JSON logs (P3-T8): on Railway these lines are the only window
// into the public demo. Verbosity via LOG_LEVEL, default info.
const logger = createLogger({ level: env.logLevel });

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
  sessionMaxSegmentMinutes: env.sessionMaxSegmentMinutes,
  logger,
});

const server = app.listen(env.port, () => {
  logger.info("server listening", {
    port: env.port,
    mode: env.isProduction ? "production" : "development",
  });
});

// Inactive-workspace cleanup (P3-T3): one pass shortly after boot (also the
// wake-up pass when Railway resumes the sleeping instance), then daily.
// Failures are logged inside the scheduler and never take the server down.
let stopWorkspaceCleanup: (() => void) | undefined;
if (env.workspaceCleanup.enabled) {
  const cleanup = new WorkspaceCleanupService(
    new WorkspaceRepository(prisma),
    env.workspaceCleanup.retentionDays,
  );
  stopWorkspaceCleanup = startWorkspaceCleanupScheduler({
    run: () => cleanup.runOnce(new Date()),
    log: (message) => logger.info(message),
    logError: (message, error) =>
      logger.error(message, { err: error instanceof Error ? error : new Error(String(error)) }),
  });
}

// Railway sends SIGTERM on redeploy and when the free service sleeps:
// drain in-flight requests, stop the cleanup scheduler, disconnect Prisma,
// exit 0 (P3-T8). The health endpoint is not flipped to degraded first
// because `server.close()` stops new connections immediately, so there is
// nobody left to answer it to.
registerShutdownHandlers(
  createGracefulShutdown({
    server,
    disconnect: async () => {
      stopWorkspaceCleanup?.();
      await prisma.$disconnect();
    },
    logger,
  }),
);
