// Inactive-workspace cleanup configuration (P3-T3). The public demo mints a
// workspace per visitor and most never come back, so abandoned workspaces
// are deleted to keep the free-tier database (0.5 GB on Railway) from
// filling with dead demo data.

// PLAN.md section 9 sets the default retention at 30 days, matching the
// sliding session cookie lifetime: past 30 days without a visit the cookie
// has expired anyway, so the workspace is already unreachable and keeping
// its rows longer only wastes database space.
export const DEFAULT_WORKSPACE_RETENTION_DAYS = 30;

// Upper bound per cleanup run, oldest first. A backlog larger than this is
// drained over subsequent runs instead of one long delete competing with
// live traffic.
export const WORKSPACE_CLEANUP_BATCH_SIZE = 200;

// First run shortly after boot, delayed so it never competes with the
// platform healthcheck while the instance wakes up. On Railway the app
// sleeps when idle, so this boot run is also the wake-up run.
export const WORKSPACE_CLEANUP_INITIAL_DELAY_MS = 60_000;

// Then once a day while the process stays up.
export const WORKSPACE_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface WorkspaceCleanupConfig {
  enabled: boolean;
  retentionDays: number;
}

export const DEFAULT_WORKSPACE_CLEANUP: WorkspaceCleanupConfig = {
  enabled: true,
  retentionDays: DEFAULT_WORKSPACE_RETENTION_DAYS,
};
