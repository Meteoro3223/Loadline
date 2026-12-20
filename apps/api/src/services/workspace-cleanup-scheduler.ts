import {
  WORKSPACE_CLEANUP_INITIAL_DELAY_MS,
  WORKSPACE_CLEANUP_INTERVAL_MS,
} from "../config/cleanup.js";

export interface WorkspaceCleanupSchedulerOptions {
  // One cleanup pass; resolves with how many workspaces were deleted.
  run: () => Promise<number>;
  initialDelayMs?: number;
  intervalMs?: number;
  // Receives a one-line summary after each successful pass that deleted
  // something, and the error after a failed one. Cleanup failures are
  // reported here and never crash the server.
  log?: (message: string) => void;
  logError?: (message: string, error: unknown) => void;
}

// Schedules cleanup without any external cron: one pass shortly after boot
// (delayed past the platform healthcheck) and then periodically while the
// process lives. On Railway the app sleeps when idle and the boot pass runs
// again on wake, which is exactly when abandoned workspaces should go.
// Timers are unref'd so they never keep the process alive on their own.
// Returns a stop function for tests and graceful shutdown.
export function startWorkspaceCleanupScheduler(
  options: WorkspaceCleanupSchedulerOptions,
): () => void {
  const log = options.log ?? ((message: string) => process.stdout.write(`${message}\n`));
  const logError =
    options.logError ??
    ((message: string, error: unknown) => {
      process.stderr.write(
        `${message}: ${error instanceof Error ? error.message : String(error)}\n`,
      );
    });

  let running = false;
  const pass = async (): Promise<void> => {
    if (running) {
      return;
    }
    running = true;
    try {
      const deleted = await options.run();
      if (deleted > 0) {
        log(`Workspace cleanup deleted ${deleted} inactive workspace(s).`);
      }
    } catch (error) {
      logError("Workspace cleanup failed", error);
    } finally {
      running = false;
    }
  };

  const initialTimer = setTimeout(() => {
    void pass();
  }, options.initialDelayMs ?? WORKSPACE_CLEANUP_INITIAL_DELAY_MS);
  initialTimer.unref();

  const intervalTimer = setInterval(() => {
    void pass();
  }, options.intervalMs ?? WORKSPACE_CLEANUP_INTERVAL_MS);
  intervalTimer.unref();

  return () => {
    clearTimeout(initialTimer);
    clearInterval(intervalTimer);
  };
}
