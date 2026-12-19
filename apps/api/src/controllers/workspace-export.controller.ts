import type { Request, Response } from "express";
import { getWorkspaceId } from "../middleware/require-workspace.js";
import type { WorkspaceExportService } from "../services/workspace-export.service.js";

export interface WorkspaceExportController {
  get: (req: Request, res: Response) => Promise<void>;
}

// `workspaceId` always comes from the session middleware (`getWorkspaceId`),
// never from the body, query or URL. The response is a downloadable JSON
// attachment; the date in the filename is the export instant's UTC date.
export function createWorkspaceExportController(
  service: WorkspaceExportService,
): WorkspaceExportController {
  return {
    async get(req: Request, res: Response): Promise<void> {
      const workspaceExport = await service.exportWorkspace(getWorkspaceId(req));
      const date = workspaceExport.exportedAt.slice(0, 10);
      res
        .status(200)
        .setHeader("Content-Type", "application/json; charset=utf-8")
        .setHeader("Content-Disposition", `attachment; filename="loadline-export-${date}.json"`)
        // Pretty-printed: this file is a human-inspectable backup.
        .send(`${JSON.stringify(workspaceExport, null, 2)}\n`);
    },
  };
}
