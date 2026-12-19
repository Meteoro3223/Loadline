import { WORKSPACE_EXPORT_VERSION } from "@loadline/shared";
import type { WorkspaceExportDto } from "@loadline/shared";
import { NotFoundError } from "../errors.js";
import type { WorkspaceRepository } from "../repositories/workspace.repository.js";
import type { AvailabilityService } from "./availability.service.js";
import type { CoursesService } from "./courses.service.js";
import type { TasksService } from "./tasks.service.js";

// Full workspace export (P3-T7): the safety copy while there are no accounts
// and losing the cookie means losing access. Reuses the existing services so
// DTO mapping stays identical to the resource APIs; every read is scoped by
// the authenticated `workspaceId`, and no credential material (token hash)
// or ownership id is included. Archived courses and completed tasks are
// part of the backup, so nothing is filtered out.
export class WorkspaceExportService {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly courses: CoursesService,
    private readonly tasks: TasksService,
    private readonly availability: AvailabilityService,
    private readonly clock: () => Date,
  ) {}

  async exportWorkspace(workspaceId: string): Promise<WorkspaceExportDto> {
    const workspace = await this.workspaces.findById(workspaceId);
    if (workspace === null) {
      // The session middleware resolved this id from the cookie, so a miss
      // means the workspace was deleted mid-request.
      throw new NotFoundError("Workspace");
    }

    const [courses, tasks, availability] = await Promise.all([
      this.courses.list(workspaceId, "all"),
      // Creation order keeps the file stable and diff-friendly.
      this.tasks.list(workspaceId, { sort: "createdAt" }),
      // AvailabilityService merges stored rows over the defaults, so the
      // export always carries the effective seven days.
      this.availability.get(workspaceId),
    ]);

    return {
      version: WORKSPACE_EXPORT_VERSION,
      exportedAt: this.clock().toISOString(),
      timezone: workspace.timezone,
      courses,
      tasks,
      availability,
    };
  }
}
