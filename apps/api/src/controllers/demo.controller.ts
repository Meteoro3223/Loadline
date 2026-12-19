import type { Request, Response } from "express";
import { getWorkspaceId } from "../middleware/require-workspace.js";
import type { DemoService } from "../services/demo.service.js";

export interface DemoController {
  reset: (req: Request, res: Response) => Promise<void>;
}

// `workspaceId` always comes from the session middleware (`getWorkspaceId`),
// never from the body, query or URL: a reset can only wipe the caller's own
// workspace. The response is the shared demo-reset DTO.
export function createDemoController(service: DemoService): DemoController {
  return {
    async reset(req: Request, res: Response): Promise<void> {
      const result = await service.reset(getWorkspaceId(req));
      res.status(200).json(result);
    },
  };
}
