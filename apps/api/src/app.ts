import express from "express";
import type { Express, NextFunction, Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import { checkDatabase as defaultCheckDatabase, prisma as defaultPrisma } from "./db.js";
import { resolveApiLimits } from "./config/limits.js";
import type { ApiLimitsOverrides } from "./config/limits.js";
import {
  ApiError,
  apiErrorBody,
  getBodyParserErrorType,
  InvalidJsonError,
  PayloadTooLargeError,
  RateLimitError,
} from "./errors.js";
import { silentLogger } from "./lib/logger.js";
import type { Logger } from "./lib/logger.js";
import { createRateLimitMiddleware } from "./middleware/rate-limit.js";
import { createRequestLogger, getRequestId, requestPath } from "./middleware/request-logger.js";
import { CACHE_CONTROL_HEADER, NO_STORE_CACHE_CONTROL } from "./middleware/no-store.js";
import { AvailabilityRepository } from "./repositories/availability.repository.js";
import { CourseRepository } from "./repositories/course.repository.js";
import { DemoRepository } from "./repositories/demo.repository.js";
import { StudySessionRepository } from "./repositories/study-session.repository.js";
import { TaskRepository } from "./repositories/task.repository.js";
import { WorkspaceRepository } from "./repositories/workspace.repository.js";
import { createAvailabilityRouter } from "./routes/availability.js";
import { createCoursesRouter } from "./routes/courses.js";
import { createDemoRouter } from "./routes/demo.js";
import { createTasksRouter } from "./routes/tasks.js";
import { createTodayRouter } from "./routes/today.js";
import { createWorkspaceExportRouter } from "./routes/workspace-export.js";
import { createApiRouter } from "./routes/index.js";
import type { ProtectedRoute } from "./routes/index.js";
import { AvailabilityService } from "./services/availability.service.js";
import { CoursesService } from "./services/courses.service.js";
import { DemoService } from "./services/demo.service.js";
import { TasksService } from "./services/tasks.service.js";
import { TodayService } from "./services/today.service.js";
import { WorkspaceExportService } from "./services/workspace-export.service.js";
import { WorkspaceSessionService } from "./services/workspace-session.service.js";
import { createStudySessionsRouter, createTaskSessionsRouter } from "./routes/study-sessions.js";
import { StudySessionsService } from "./services/study-sessions.service.js";
import { createStaticWebRouter } from "./static-web.js";

export interface CreateAppOptions {
  // Injectable so the smoke test covers the up/down paths without
  // needing a live Postgres. Defaults to a real `SELECT 1` probe.
  checkDatabase?: () => Promise<void>;
  // Tests inject the test-database client; production uses the shared client.
  prisma?: PrismaClient;
  // Injected from the composition root (`server.ts`), never read from
  // `process.env` inside the middleware. Tests can cover both cookie modes.
  secureCookies?: boolean;
  // Injected clock so session tests never sleep.
  clock?: () => Date;
  // Seed new workspaces with the demo data (P3-T1). Defaults to false here
  // so tests start from empty workspaces; `server.ts` enables it from
  // `SEED_DEMO_DATA` (on by default) for the real deployment.
  seedDemoData?: boolean;
  // Production only (P3-T4): directory with the built web app. When set,
  // Express serves the SPA and its assets; when omitted (development and
  // tests) only the API is mounted and Vite serves the web.
  webDistPath?: string;
  // Demo abuse limits (P3-T2): body cap, per-workspace quotas, trust proxy
  // and rate limiting. Defaults are generous for honest use; tests inject
  // low values to exercise the rejections without thousands of requests.
  limits?: ApiLimitsOverrides;
  // Structured logger (P3-T8). Defaults to silent so tests stay quiet;
  // `server.ts` injects the real JSON logger.
  logger?: Logger;
  // Orphan-session cap in minutes (P4-T2). Defaults to 12 hours; tests
  // inject a small value to exercise capping without waiting.
  sessionMaxSegmentMinutes?: number;
  // Test seam for a probe route. Production resources are added here too.
  protectedRouters?: readonly ProtectedRoute[];
}

// Translates body-parser failures into typed API errors. Any other error is
// unexpected and stays opaque to the client.
function toApiError(error: unknown): ApiError | null {
  if (error instanceof ApiError) {
    return error;
  }

  const parserType = getBodyParserErrorType(error);
  if (parserType === "entity.parse.failed") {
    return new InvalidJsonError();
  }
  if (parserType === "entity.too.large") {
    return new PayloadTooLargeError();
  }

  return null;
}

// Application factory (no `listen()` here) so Supertest can use it.
export function createApp(options: CreateAppOptions = {}): Express {
  const check = options.checkDatabase ?? defaultCheckDatabase;
  const prisma = options.prisma ?? defaultPrisma;
  const secureCookies = options.secureCookies ?? false;
  const clock = options.clock ?? ((): Date => new Date());
  const limits = resolveApiLimits(options.limits);
  const logger = options.logger ?? silentLogger;

  const app = express();

  app.disable("x-powered-by");
  // First, so every response (including rate-limit rejections and body
  // parser failures) gets a request id and exactly one log line.
  app.use(createRequestLogger(logger));
  // Only behind a known proxy (Railway, via TRUST_PROXY) may X-Forwarded-For
  // decide the client IP the rate limiter keys on.
  if (limits.trustProxy) {
    app.set("trust proxy", 1);
  }
  // Rate limiting runs before body parsing so rejected floods cost almost
  // nothing. It keys on IP only; workspace quotas are enforced in services.
  if (limits.rateLimit !== false) {
    app.use("/api/v1", createRateLimitMiddleware({ config: limits.rateLimit, clock }));
  }
  app.use(express.json({ limit: limits.bodyLimitBytes }));

  const workspaceRepository = new WorkspaceRepository(prisma);
  const demoRepository = new DemoRepository(prisma);
  const workspaceSession = new WorkspaceSessionService(
    workspaceRepository,
    options.seedDemoData === true ? demoRepository : undefined,
  );
  const demo = new DemoService(demoRepository, workspaceRepository, clock);
  const courseRepository = new CourseRepository(prisma);
  const courses = new CoursesService(courseRepository, clock, limits.maxCoursesPerWorkspace);
  const taskRepository = new TaskRepository(prisma);
  const tasks = new TasksService(
    taskRepository,
    courseRepository,
    clock,
    limits.maxTasksPerWorkspace,
  );
  const studySessions = new StudySessionsService(
    new StudySessionRepository(prisma),
    taskRepository,
    clock,
    options.sessionMaxSegmentMinutes,
  );
  const availability = new AvailabilityService(new AvailabilityRepository(prisma));
  const today = new TodayService(workspaceRepository, taskRepository, availability, clock);
  const workspaceExport = new WorkspaceExportService(
    workspaceRepository,
    courses,
    tasks,
    availability,
    clock,
  );

  app.use(
    "/api/v1",
    createApiRouter({
      health: { checkDatabase: check, logger },
      workspaceSession: { service: workspaceSession, secureCookies, clock },
      // Production resources are protected by default; tests may add probes.
      protectedRouters: [
        { path: "/courses", router: createCoursesRouter(courses) },
        { path: "/tasks", router: createTasksRouter(tasks) },
        { path: "/availability", router: createAvailabilityRouter(availability) },
        { path: "/today", router: createTodayRouter(today) },
        { path: "/workspace/export", router: createWorkspaceExportRouter(workspaceExport) },
        { path: "/demo", router: createDemoRouter(demo) },
        { path: "/sessions", router: createStudySessionsRouter(studySessions) },
        { path: "/tasks", router: createTaskSessionsRouter(studySessions) },
        ...(options.protectedRouters ?? []),
      ],
    }),
  );

  // Production web build (P3-T4), mounted after the API so /api/* always
  // wins and unknown API routes stay JSON 404s. A missing build logs a
  // warning instead of crash-looping: the API and healthcheck still answer,
  // which makes a broken deploy diagnosable from the logs.
  if (options.webDistPath !== undefined) {
    const staticWeb = createStaticWebRouter(options.webDistPath);
    if (staticWeb === null) {
      logger.error("web build not found, serving API only", {
        webDistPath: options.webDistPath,
        hint: "Run the production build or fix WEB_DIST_PATH.",
      });
    } else {
      app.use(staticWeb);
    }
  }

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Not found" } });
  });

  // Central error handler. Typed errors keep their status/code; anything else
  // is logged server-side and returned as an opaque 500.
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    // `express.json` runs before the API router, so its failures never reach
    // the router-level Cache-Control middleware. Cover them here.
    if (req.originalUrl.startsWith("/api/v1")) {
      res.setHeader(CACHE_CONTROL_HEADER, NO_STORE_CACHE_CONTROL);
    }

    const apiError = toApiError(err);
    if (apiError !== null) {
      if (apiError.statusCode >= 500) {
        logger.error("api error", {
          requestId: getRequestId(res),
          method: req.method,
          path: requestPath(req),
          status: apiError.statusCode,
          code: apiError.code,
          err: apiError,
        });
      }
      if (apiError instanceof RateLimitError) {
        res.setHeader("Retry-After", String(apiError.retryAfterSeconds));
      }
      res.status(apiError.statusCode).json(apiErrorBody(apiError));
      return;
    }

    // Stack goes to the server log only; the client response below stays
    // opaque. Headers, cookies and bodies are never logged.
    logger.error("unhandled api error", {
      requestId: getRequestId(res),
      method: req.method,
      path: requestPath(req),
      err: err instanceof Error ? err : new Error(String(err)),
    });
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
  });

  return app;
}
