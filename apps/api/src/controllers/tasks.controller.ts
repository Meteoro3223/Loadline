import {
  createTaskSchema,
  listTasksQuerySchema,
  taskIdParamsSchema,
  updateTaskSchema,
} from "@loadline/shared";
import type { Request, Response } from "express";
import { parseOrThrow } from "../lib/validate.js";
import { getWorkspaceId } from "../middleware/require-workspace.js";
import type { TasksService } from "../services/tasks.service.js";

export interface TasksController {
  list: (req: Request, res: Response) => Promise<void>;
  get: (req: Request, res: Response) => Promise<void>;
  create: (req: Request, res: Response) => Promise<void>;
  update: (req: Request, res: Response) => Promise<void>;
  remove: (req: Request, res: Response) => Promise<void>;
}

// `workspaceId` always comes from the session middleware (`getWorkspaceId`),
// never from the body, query or URL. Bodies, query and params are validated
// with the shared Zod schemas before the service sees them.
export function createTasksController(service: TasksService): TasksController {
  return {
    async list(req: Request, res: Response): Promise<void> {
      const query = parseOrThrow(listTasksQuerySchema, req.query);
      const tasks = await service.list(getWorkspaceId(req), query);
      res.status(200).json({ tasks });
    },

    async get(req: Request, res: Response): Promise<void> {
      const { id } = parseOrThrow(taskIdParamsSchema, req.params);
      const task = await service.get(getWorkspaceId(req), id);
      res.status(200).json({ task });
    },

    async create(req: Request, res: Response): Promise<void> {
      const input = parseOrThrow(createTaskSchema, req.body);
      const task = await service.create(getWorkspaceId(req), input);
      res.status(201).json({ task });
    },

    async update(req: Request, res: Response): Promise<void> {
      const { id } = parseOrThrow(taskIdParamsSchema, req.params);
      const input = parseOrThrow(updateTaskSchema, req.body);
      const task = await service.update(getWorkspaceId(req), id, input);
      res.status(200).json({ task });
    },

    async remove(req: Request, res: Response): Promise<void> {
      const { id } = parseOrThrow(taskIdParamsSchema, req.params);
      await service.delete(getWorkspaceId(req), id);
      res.status(204).send();
    },
  };
}
