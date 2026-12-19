import { Router } from "express";
import { createDemoController } from "../controllers/demo.controller.js";
import { asyncHandler } from "../lib/async-handler.js";
import type { DemoService } from "../services/demo.service.js";

// Mounted behind `requireWorkspace` in `routes/index.ts` (see `app.ts`), so
// every handler here can rely on `req.workspaceId` being set from the cookie.
export function createDemoRouter(service: DemoService): Router {
  const router = Router();
  const controller = createDemoController(service);

  router.post("/reset", asyncHandler(controller.reset));

  return router;
}
