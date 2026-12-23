import {
  manualSessionSchema,
  sessionIdParamsSchema,
  stopSessionSchema,
  taskSessionParamsSchema,
} from "@loadline/shared";
import type { Request, Response } from "express";
import { parseOrThrow } from "../lib/validate.js";
import { getWorkspaceId } from "../middleware/require-workspace.js";
import type { StudySessionsService } from "../services/study-sessions.service.js";

export interface StudySessionsController {
  start: (req: Request, res: Response) => Promise<void>;
  manual: (req: Request, res: Response) => Promise<void>;
  listByTask: (req: Request, res: Response) => Promise<void>;
  active: (req: Request, res: Response) => Promise<void>;
  pause: (req: Request, res: Response) => Promise<void>;
  resume: (req: Request, res: Response) => Promise<void>;
  stop: (req: Request, res: Response) => Promise<void>;
}

// `workspaceId` always comes from the session middleware, never the client.
// Start/pause/resume take no body; stop/manual bodies are validated with the
// shared schemas. An absent stop body means "apply the proposal".
export function createStudySessionsController(
  service: StudySessionsService,
): StudySessionsController {
  return {
    async start(req: Request, res: Response): Promise<void> {
      const { taskId } = parseOrThrow(taskSessionParamsSchema, req.params);
      const session = await service.start(getWorkspaceId(req), taskId);
      res.status(201).json({ session });
    },

    async manual(req: Request, res: Response): Promise<void> {
      const { taskId } = parseOrThrow(taskSessionParamsSchema, req.params);
      const input = parseOrThrow(manualSessionSchema, req.body);
      const result = await service.manual(getWorkspaceId(req), taskId, input);
      res.status(201).json(result);
    },

    async listByTask(req: Request, res: Response): Promise<void> {
      const { taskId } = parseOrThrow(taskSessionParamsSchema, req.params);
      const sessions = await service.listByTask(getWorkspaceId(req), taskId);
      res.status(200).json({ sessions });
    },

    async active(req: Request, res: Response): Promise<void> {
      const session = await service.active(getWorkspaceId(req));
      res.status(200).json({ session });
    },

    async pause(req: Request, res: Response): Promise<void> {
      const { sessionId } = parseOrThrow(sessionIdParamsSchema, req.params);
      const session = await service.pause(getWorkspaceId(req), sessionId);
      res.status(200).json({ session });
    },

    async resume(req: Request, res: Response): Promise<void> {
      const { sessionId } = parseOrThrow(sessionIdParamsSchema, req.params);
      const session = await service.resume(getWorkspaceId(req), sessionId);
      res.status(200).json({ session });
    },

    async stop(req: Request, res: Response): Promise<void> {
      const { sessionId } = parseOrThrow(sessionIdParamsSchema, req.params);
      const input = parseOrThrow(stopSessionSchema, req.body ?? {});
      const result = await service.stop(getWorkspaceId(req), sessionId, input);
      res.status(200).json(result);
    },
  };
}
