import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startWorkspaceCleanupScheduler } from "./workspace-cleanup-scheduler.js";

// Unit tests for the P3-T3 scheduler timing with fake timers: delayed first
// pass after boot, then periodic, errors contained.

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("startWorkspaceCleanupScheduler", () => {
  it("runs after the initial delay and then on the interval", async () => {
    const run = vi.fn(async () => 0);
    const stop = startWorkspaceCleanupScheduler({
      run,
      initialDelayMs: 60_000,
      intervalMs: 24 * 60 * 60 * 1000,
      log: () => undefined,
      logError: () => undefined,
    });

    await vi.advanceTimersByTimeAsync(59_999);
    expect(run).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(run).toHaveBeenCalledTimes(2);

    stop();
    await vi.advanceTimersByTimeAsync(48 * 60 * 60 * 1000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("logs deletions and contains failures without stopping the schedule", async () => {
    const log = vi.fn();
    const logError = vi.fn();
    const run = vi
      .fn<() => Promise<number>>()
      .mockRejectedValueOnce(new Error("database unavailable"))
      .mockResolvedValue(3);
    const stop = startWorkspaceCleanupScheduler({
      run,
      initialDelayMs: 1_000,
      intervalMs: 10_000,
      log,
      logError,
    });

    await vi.advanceTimersByTimeAsync(1_000);
    expect(logError).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(10_000);
    expect(log).toHaveBeenCalledWith("Workspace cleanup deleted 3 inactive workspace(s).");

    stop();
  });

  it("never overlaps two passes", async () => {
    let release: (() => void) | undefined;
    const run = vi.fn(
      () =>
        new Promise<number>((resolve) => {
          release = () => resolve(0);
        }),
    );
    const stop = startWorkspaceCleanupScheduler({
      run,
      initialDelayMs: 1_000,
      intervalMs: 5_000,
      log: () => undefined,
      logError: () => undefined,
    });

    await vi.advanceTimersByTimeAsync(1_000);
    expect(run).toHaveBeenCalledTimes(1);

    // Interval fires while the first pass is still running: skipped.
    await vi.advanceTimersByTimeAsync(5_000);
    expect(run).toHaveBeenCalledTimes(1);

    release?.();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(run).toHaveBeenCalledTimes(2);

    stop();
  });
});
