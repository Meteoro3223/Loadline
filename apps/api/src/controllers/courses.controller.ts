import {
  courseIdParamsSchema,
  createCourseSchema,
  listCoursesQuerySchema,
  updateCourseSchema,
} from "@proyecto-c/shared";
import type { Request, Response } from "express";
import { parseOrThrow } from "../lib/validate.js";
import { getWorkspaceId } from "../middleware/require-workspace.js";
import type { ArchivedFilter, CoursesService } from "../services/courses.service.js";

export interface CoursesController {
  list: (req: Request, res: Response) => Promise<void>;
  create: (req: Request, res: Response) => Promise<void>;
  update: (req: Request, res: Response) => Promise<void>;
  remove: (req: Request, res: Response) => Promise<void>;
}

function toArchivedFilter(archived: "true" | "false" | "all"): ArchivedFilter {
  switch (archived) {
    case "true":
      return "archived";
    case "all":
      return "all";
    case "false":
      return "active";
  }
}

// `workspaceId` always comes from the session middleware (`getWorkspaceId`),
// never from the body, query or URL. Bodies and params are validated with the
// shared Zod schemas before the service sees them.
export function createCoursesController(service: CoursesService): CoursesController {
  return {
    async list(req: Request, res: Response): Promise<void> {
      const query = parseOrThrow(listCoursesQuerySchema, req.query);
      const courses = await service.list(getWorkspaceId(req), toArchivedFilter(query.archived));
      res.status(200).json({ courses });
    },

    async create(req: Request, res: Response): Promise<void> {
      const input = parseOrThrow(createCourseSchema, req.body);
      const course = await service.create(getWorkspaceId(req), input);
      res.status(201).json({ course });
    },

    async update(req: Request, res: Response): Promise<void> {
      const { id } = parseOrThrow(courseIdParamsSchema, req.params);
      const input = parseOrThrow(updateCourseSchema, req.body);
      const course = await service.update(getWorkspaceId(req), id, input);
      res.status(200).json({ course });
    },

    async remove(req: Request, res: Response): Promise<void> {
      const { id } = parseOrThrow(courseIdParamsSchema, req.params);
      await service.delete(getWorkspaceId(req), id);
      res.status(204).send();
    },
  };
}
