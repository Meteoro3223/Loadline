import { Router } from "express";
import { createStudySessionsController } from "../controllers/study-sessions.controller.js";
import { asyncHandler } from "../lib/async-handler.js";
import type { StudySessionsService } from "../services/study-sessions.service.js";

// Both routers are mounted behind `requireWorkspace` (see `app.ts`). They are
// separate mounts — never the API root — so unknown routes keep falling
// through to the JSON 404 instead of hitting the session middleware.

// Mounted at `/sessions`: GET /sessions/active and
// POST /sessions/:sessionId/pause | /resume | /stop.
export function createStudySessionsRouter(service: StudySessionsService): Router {
  const router = Router();
  const controller = createStudySessionsController(service);

  router.get("/active", asyncHandler(controller.active));
  router.post("/:sessionId/pause", asyncHandler(controller.pause));
  router.post("/:sessionId/resume", asyncHandler(controller.resume));
  router.post("/:sessionId/stop", asyncHandler(controller.stop));

  return router;
}

// Mounted at `/tasks` alongside the tasks router:
// POST /tasks/:taskId/sessions/start | /manual, GET /tasks/:taskId/sessions.
export function createTaskSessionsRouter(service: StudySessionsService): Router {
  const router = Router();
  const controller = createStudySessionsController(service);

  router.post("/:taskId/sessions/start", asyncHandler(controller.start));
  router.post("/:taskId/sessions/manual", asyncHandler(controller.manual));
  router.get("/:taskId/sessions", asyncHandler(controller.listByTask));

  return router;
}
