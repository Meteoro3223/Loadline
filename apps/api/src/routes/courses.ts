import { Router } from "express";
import { createCoursesController } from "../controllers/courses.controller.js";
import { asyncHandler } from "../lib/async-handler.js";
import type { CoursesService } from "../services/courses.service.js";

// Mounted behind `requireWorkspace` in `routes/index.ts` (see `app.ts`), so
// every handler here can rely on `req.workspaceId` being set from the cookie.
export function createCoursesRouter(service: CoursesService): Router {
  const router = Router();
  const controller = createCoursesController(service);

  router.get("/", asyncHandler(controller.list));
  router.post("/", asyncHandler(controller.create));
  router.patch("/:id", asyncHandler(controller.update));
  router.delete("/:id", asyncHandler(controller.remove));

  return router;
}
