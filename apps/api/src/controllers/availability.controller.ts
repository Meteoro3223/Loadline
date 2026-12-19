import { updateAvailabilitySchema } from "@loadline/shared";
import type { Request, Response } from "express";
import { parseOrThrow } from "../lib/validate.js";
import { getWorkspaceId } from "../middleware/require-workspace.js";
import type { AvailabilityService } from "../services/availability.service.js";

export interface AvailabilityController {
  get: (req: Request, res: Response) => Promise<void>;
  replace: (req: Request, res: Response) => Promise<void>;
}

// `workspaceId` always comes from the session middleware (`getWorkspaceId`),
// never from the body, query or URL. The body is validated with the shared
// Zod schema before the service sees it.
export function createAvailabilityController(service: AvailabilityService): AvailabilityController {
  return {
    async get(req: Request, res: Response): Promise<void> {
      const availability = await service.get(getWorkspaceId(req));
      res.status(200).json(availability);
    },

    async replace(req: Request, res: Response): Promise<void> {
      const input = parseOrThrow(updateAvailabilitySchema, req.body);
      const availability = await service.replace(getWorkspaceId(req), input);
      res.status(200).json(availability);
    },
  };
}
