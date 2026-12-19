import { Router } from "express";
import { createWorkspaceExportController } from "../controllers/workspace-export.controller.js";
import { asyncHandler } from "../lib/async-handler.js";
import type { WorkspaceExportService } from "../services/workspace-export.service.js";

// Mounted at `/workspace/export` behind `requireWorkspace` in
// `routes/index.ts` (see `app.ts`), so the handler can rely on
// `req.workspaceId` being set from the cookie. The public
// `POST /workspace/session` bootstrap stays separate.
export function createWorkspaceExportRouter(service: WorkspaceExportService): Router {
  const router = Router();
  const controller = createWorkspaceExportController(service);

  router.get("/", asyncHandler(controller.get));

  return router;
}
