import { Router } from "express";
import { createTodayController } from "../controllers/today.controller.js";
import { asyncHandler } from "../lib/async-handler.js";
import type { TodayService } from "../services/today.service.js";

// Mounted behind `requireWorkspace` in `routes/index.ts` (see `app.ts`), so
// every handler here can rely on `req.workspaceId` being set from the cookie.
export function createTodayRouter(service: TodayService): Router {
  const router = Router();
  const controller = createTodayController(service);

  router.get("/", asyncHandler(controller.get));

  return router;
}
