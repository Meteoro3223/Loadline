import type { Prisma, PrismaClient } from "@prisma/client";
import type { DemoSeedData } from "../services/demo-seed.js";
import type { WorkspaceRecord } from "./workspace.repository.js";

const WORKSPACE_SELECT = {
  id: true,
  tokenHash: true,
  timezone: true,
  createdAt: true,
  lastSeenAt: true,
} as const;

// Persistence for the demo seed (P3-T1). Every write is scoped by the
// workspace id that owns the data: seeding a new workspace creates the
// workspace and its rows in one transaction, and resetting deletes and
// re-inserts only that workspace's rows, also in one transaction, so a
// failure halfway can never leave a half-seeded or half-wiped workspace.
export class DemoRepository {
  constructor(private readonly prisma: PrismaClient) {}

  // Creates the workspace together with its demo data atomically. The caller
  // (session service) owns the secret; only its hash reaches this layer.
  async createWorkspaceWithDemoSeed(
    tokenHash: string,
    now: Date,
    seed: DemoSeedData,
  ): Promise<WorkspaceRecord> {
    return this.prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: { tokenHash, lastSeenAt: now },
        select: WORKSPACE_SELECT,
      });
      await insertSeed(tx, workspace.id, seed);
      return workspace;
    });
  }

  // Replaces one workspace's courses, tasks and availability with a fresh
  // seed. Deletes are scoped by `workspaceId`, so no other workspace's rows
  // can be touched.
  async resetWorkspace(workspaceId: string, seed: DemoSeedData): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.task.deleteMany({ where: { workspaceId } });
      await tx.course.deleteMany({ where: { workspaceId } });
      await tx.availability.deleteMany({ where: { workspaceId } });
      await insertSeed(tx, workspaceId, seed);
    });
  }
}

async function insertSeed(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  seed: DemoSeedData,
): Promise<void> {
  const courseIds = new Map<string, string>();
  for (const course of seed.courses) {
    const created = await tx.course.create({
      data: {
        workspaceId,
        name: course.name,
        code: course.code,
        color: course.color,
      },
      select: { id: true },
    });
    courseIds.set(course.key, created.id);
  }

  await tx.task.createMany({
    data: seed.tasks.map((task) => {
      const courseId = courseIds.get(task.courseKey);
      if (courseId === undefined) {
        // The seed builder only emits tasks for its own courses; a miss here
        // is a programming error, and throwing rolls the transaction back.
        throw new Error(
          `Demo seed task "${task.title}" references unknown course ${task.courseKey}`,
        );
      }
      return {
        workspaceId,
        courseId,
        title: task.title,
        description: task.description,
        type: task.type,
        dueAt: task.dueAt,
        importance: task.importance,
        estimatedMinutes: task.estimatedMinutes,
        remainingMinutes: task.remainingMinutes,
        status: task.status,
      };
    }),
  });

  await tx.availability.createMany({
    data: seed.availability.map((day) => ({
      workspaceId,
      weekday: day.weekday,
      minutes: day.minutes,
    })),
  });
}
