import { Router } from "express";
import { createAvailabilityController } from "../controllers/availability.controller.js";
import { asyncHandler } from "../lib/async-handler.js";
import type { AvailabilityService } from "../services/availability.service.js";

// Mounted behind `requireWorkspace` in `routes/index.ts` (see `app.ts`), so
// every handler here can rely on `req.workspaceId` being set from the cookie.
export function createAvailabilityRouter(service: AvailabilityService): Router {
  const router = Router();
  const controller = createAvailabilityController(service);

  router.get("/", asyncHandler(controller.get));
  router.put("/", asyncHandler(controller.replace));

  return router;
}
