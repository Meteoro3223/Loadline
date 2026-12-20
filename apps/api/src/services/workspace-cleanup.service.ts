import { WORKSPACE_CLEANUP_BATCH_SIZE } from "../config/cleanup.js";
import type { WorkspaceRepository } from "../repositories/workspace.repository.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// Deletes workspaces whose last activity (`lastSeenAt`, touched at most once
// per hour on authenticated requests) is older than the retention window.
// `now` is injected so the cutoff is deterministic in tests; scheduling
// lives in `workspace-cleanup-scheduler.ts`, this service only runs one
// bounded pass and reports how many workspaces it removed.
export class WorkspaceCleanupService {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly retentionDays: number,
    private readonly batchSize: number = WORKSPACE_CLEANUP_BATCH_SIZE,
  ) {}

  async runOnce(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - this.retentionDays * DAY_MS);
    return this.workspaces.deleteInactiveBefore(cutoff, this.batchSize);
  }
}
