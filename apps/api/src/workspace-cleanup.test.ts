import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { WorkspaceRepository } from "./repositories/workspace.repository.js";
import { WorkspaceCleanupService } from "./services/workspace-cleanup.service.js";
import { disconnectTestDatabase, resetDatabase, testPrisma } from "./test/database.js";

// Integration tests for P3-T3 against the real test Postgres: abandoned
// workspaces are deleted with all their content, anything recently active
// is untouchable, and each pass is batch-bounded.

const NOW = new Date("2030-01-31T09:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * DAY_MS);
}

let tokenCounter = 0;

async function createWorkspace(lastSeenAt: Date, createdAt = lastSeenAt): Promise<string> {
  tokenCounter += 1;
  const workspace = await testPrisma.workspace.create({
    data: { tokenHash: `cleanup-test-${tokenCounter}`, createdAt, lastSeenAt },
    select: { id: true },
  });
  return workspace.id;
}

async function fillWorkspace(workspaceId: string): Promise<void> {
  const course = await testPrisma.course.create({
    data: { workspaceId, name: "Cálculo", color: "#0e9594" },
    select: { id: true },
  });
  await testPrisma.task.create({
    data: {
      workspaceId,
      courseId: course.id,
      title: "Entrega",
      type: "ASSIGNMENT",
      dueAt: NOW,
      importance: "MEDIUM",
      estimatedMinutes: 60,
      remainingMinutes: 60,
      status: "TODO",
    },
  });
  await testPrisma.availability.create({ data: { workspaceId, weekday: 1, minutes: 180 } });
}

function cleanupService(retentionDays = 30, batchSize?: number): WorkspaceCleanupService {
  return new WorkspaceCleanupService(new WorkspaceRepository(testPrisma), retentionDays, batchSize);
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe("inactive workspace cleanup (P3-T3)", () => {
  it("deletes a long-inactive workspace with all its content", async () => {
    const staleId = await createWorkspace(daysAgo(45));
    await fillWorkspace(staleId);

    const deleted = await cleanupService().runOnce(NOW);

    expect(deleted).toBe(1);
    expect(await testPrisma.workspace.findUnique({ where: { id: staleId } })).toBeNull();
    expect(await testPrisma.course.count()).toBe(0);
    expect(await testPrisma.task.count()).toBe(0);
    expect(await testPrisma.availability.count()).toBe(0);
  });

  it("keeps recent workspaces and old workspaces that are still active", async () => {
    const recentId = await createWorkspace(daysAgo(2));
    // Created long ago but seen yesterday: activity, not age, decides.
    const activeId = await createWorkspace(daysAgo(1), daysAgo(200));
    // Exactly at the retention boundary is not yet inactive.
    const boundaryId = await createWorkspace(daysAgo(30));
    await fillWorkspace(activeId);

    const deleted = await cleanupService().runOnce(NOW);

    expect(deleted).toBe(0);
    const remaining = await testPrisma.workspace.findMany({ select: { id: true } });
    expect(remaining.map(({ id }) => id).sort()).toEqual([recentId, activeId, boundaryId].sort());
    expect(await testPrisma.task.count()).toBe(1);
  });

  it("deletes at most the batch size per pass, oldest first", async () => {
    const oldestId = await createWorkspace(daysAgo(90));
    const middleId = await createWorkspace(daysAgo(60));
    const newestStaleId = await createWorkspace(daysAgo(40));

    const service = cleanupService(30, 2);
    expect(await service.runOnce(NOW)).toBe(2);

    const remaining = await testPrisma.workspace.findMany({ select: { id: true } });
    expect(remaining).toEqual([{ id: newestStaleId }]);
    expect(remaining.map(({ id }) => id)).not.toContain(oldestId);
    expect(remaining.map(({ id }) => id)).not.toContain(middleId);

    // The next pass drains the rest of the backlog.
    expect(await service.runOnce(NOW)).toBe(1);
    expect(await testPrisma.workspace.count()).toBe(0);
  });

  it("honours a configurable retention window", async () => {
    const idleId = await createWorkspace(daysAgo(45));

    // With 90 days of retention the same workspace is still kept...
    expect(await cleanupService(90).runOnce(NOW)).toBe(0);
    expect(await testPrisma.workspace.count()).toBe(1);

    // ...and with 7 days it goes.
    expect(await cleanupService(7).runOnce(NOW)).toBe(1);
    expect(await testPrisma.workspace.findUnique({ where: { id: idleId } })).toBeNull();
  });
});
