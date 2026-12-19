import type { DemoResetResponseDto } from "@loadline/shared";
import { NotFoundError } from "../errors.js";
import type { DemoRepository } from "../repositories/demo.repository.js";
import type { WorkspaceRepository } from "../repositories/workspace.repository.js";
import { buildDemoSeed } from "./demo-seed.js";

// Demo data lifecycle (P3-T1): restoring the example data for one workspace.
// Seeding brand-new workspaces lives in the session service, which creates
// the workspace and its seed atomically through DemoRepository.
export class DemoService {
  constructor(
    private readonly demo: DemoRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly clock: () => Date,
  ) {}

  // Wipes the workspace's courses, tasks and availability and re-seeds the
  // example data with deadlines relative to today in its timezone.
  async reset(workspaceId: string): Promise<DemoResetResponseDto> {
    const workspace = await this.workspaces.findById(workspaceId);
    if (workspace === null) {
      // The session middleware resolved this id from the cookie, so a miss
      // means the workspace was deleted mid-request.
      throw new NotFoundError("Workspace");
    }

    const seed = buildDemoSeed(this.clock(), workspace.timezone);
    await this.demo.resetWorkspace(workspaceId, seed);

    return { demo: { courses: seed.courses.length, tasks: seed.tasks.length } };
  }
}
