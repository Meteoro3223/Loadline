import type { Request, Response } from "express";
import { getWorkspaceId } from "../middleware/require-workspace.js";
import type { TodayService } from "../services/today.service.js";

export interface TodayController {
  get: (req: Request, res: Response) => Promise<void>;
}

// `workspaceId` always comes from the session middleware (`getWorkspaceId`),
// never from the body, query or URL. The response is the Today DTO directly,
// like availability.
export function createTodayController(service: TodayService): TodayController {
  return {
    async get(req: Request, res: Response): Promise<void> {
      const today = await service.get(getWorkspaceId(req));
      res.status(200).json(today);
    },
  };
}
