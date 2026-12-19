import { Router } from "express";
import { createTasksController } from "../controllers/tasks.controller.js";
import { asyncHandler } from "../lib/async-handler.js";
import type { TasksService } from "../services/tasks.service.js";

// Mounted behind `requireWorkspace` in `routes/index.ts` (see `app.ts`), so
// every handler here can rely on `req.workspaceId` being set from the cookie.
export function createTasksRouter(service: TasksService): Router {
  const router = Router();
  const controller = createTasksController(service);

  router.get("/", asyncHandler(controller.list));
  router.post("/", asyncHandler(controller.create));
  router.get("/:id", asyncHandler(controller.get));
  router.patch("/:id", asyncHandler(controller.update));
  router.delete("/:id", asyncHandler(controller.remove));

  return router;
}
