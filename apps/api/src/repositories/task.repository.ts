import type { Prisma, PrismaClient } from "@prisma/client";
import type { TaskImportance, TaskStatus, TaskType } from "@loadline/shared";

export interface TaskRecord {
  id: string;
  workspaceId: string;
  courseId: string | null;
  title: string;
  description: string | null;
  type: TaskType;
  dueAt: Date;
  importance: TaskImportance;
  estimatedMinutes: number;
  remainingMinutes: number;
  status: TaskStatus;
  completedAt: Date | null;
  createdAt: Date;
}

// Input types deliberately have no `workspaceId`: it always comes from the
// authenticated parameter, never from the caller's payload.
export interface CreateTaskRecordInput {
  courseId: string | null;
  title: string;
  description: string | null;
  type: TaskType;
  dueAt: Date;
  importance: TaskImportance;
  estimatedMinutes: number;
  remainingMinutes: number;
  status: TaskStatus;
}

export interface UpdateTaskRecordInput {
  courseId?: string | null;
  title?: string;
  description?: string | null;
  type?: TaskType;
  dueAt?: Date;
  importance?: TaskImportance;
  estimatedMinutes?: number;
  remainingMinutes?: number;
  status?: TaskStatus;
  completedAt?: Date | null;
}

export interface ListTasksFilter {
  status?: TaskStatus;
  courseId?: string;
  sort: "dueAt" | "createdAt";
}

const TASK_SELECT = {
  id: true,
  workspaceId: true,
  courseId: true,
  title: true,
  description: true,
  type: true,
  dueAt: true,
  importance: true,
  estimatedMinutes: true,
  remainingMinutes: true,
  status: true,
  completedAt: true,
  createdAt: true,
} as const;

// Pattern for every workspace-owned repository:
// - `workspaceId` is the mandatory first parameter;
// - every query includes it in `where`, including update and delete;
// - a row from another workspace is indistinguishable from a missing row.
export class TaskRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async list(workspaceId: string, filter: ListTasksFilter): Promise<TaskRecord[]> {
    return this.prisma.task.findMany({
      where: {
        workspaceId,
        ...(filter.status === undefined ? {} : { status: filter.status }),
        ...(filter.courseId === undefined ? {} : { courseId: filter.courseId }),
      },
      // `id` breaks ties so ordering is deterministic.
      orderBy: [{ [filter.sort]: "asc" }, { id: "asc" }],
      select: TASK_SELECT,
    });
  }

  // Open tasks for the Today ranking. The engine also excludes DONE tasks,
  // but not loading them keeps the query proportional to actionable work.
  async listOpen(workspaceId: string): Promise<TaskRecord[]> {
    return this.prisma.task.findMany({
      where: { workspaceId, status: { not: "DONE" } },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }],
      select: TASK_SELECT,
    });
  }

  async findById(workspaceId: string, id: string): Promise<TaskRecord | null> {
    return this.prisma.task.findFirst({
      where: { id, workspaceId },
      select: TASK_SELECT,
    });
  }

  async create(workspaceId: string, input: CreateTaskRecordInput): Promise<TaskRecord> {
    return this.prisma.task.create({
      // `workspaceId` comes only from the parameter. Any extra runtime
      // property in `input` is ignored because the data object is explicit.
      data: {
        workspaceId,
        courseId: input.courseId,
        title: input.title,
        description: input.description,
        type: input.type,
        dueAt: input.dueAt,
        importance: input.importance,
        estimatedMinutes: input.estimatedMinutes,
        remainingMinutes: input.remainingMinutes,
        status: input.status,
      },
      select: TASK_SELECT,
    });
  }

  async count(workspaceId: string): Promise<number> {
    return this.prisma.task.count({ where: { workspaceId } });
  }

  // Quota-checked create (P3-T2): returns null when the workspace already
  // holds `limit` tasks. Same per-workspace advisory lock as courses, so
  // concurrent creates cannot overshoot. The demo seed bypasses this.
  async createWithinQuota(
    workspaceId: string,
    limit: number,
    input: CreateTaskRecordInput,
  ): Promise<TaskRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`;
      const count = await tx.task.count({ where: { workspaceId } });
      if (count >= limit) {
        return null;
      }
      return tx.task.create({
        data: {
          workspaceId,
          courseId: input.courseId,
          title: input.title,
          description: input.description,
          type: input.type,
          dueAt: input.dueAt,
          importance: input.importance,
          estimatedMinutes: input.estimatedMinutes,
          remainingMinutes: input.remainingMinutes,
          status: input.status,
        },
        select: TASK_SELECT,
      });
    });
  }

  async update(
    workspaceId: string,
    id: string,
    input: UpdateTaskRecordInput,
  ): Promise<TaskRecord | null> {
    // Unchecked input so the scalar `courseId` foreign key can be written
    // directly; ownership was already verified in the service.
    const data: Prisma.TaskUncheckedUpdateManyInput = {};
    if (input.courseId !== undefined) {
      data.courseId = input.courseId;
    }
    if (input.title !== undefined) {
      data.title = input.title;
    }
    if (input.description !== undefined) {
      data.description = input.description;
    }
    if (input.type !== undefined) {
      data.type = input.type;
    }
    if (input.dueAt !== undefined) {
      data.dueAt = input.dueAt;
    }
    if (input.importance !== undefined) {
      data.importance = input.importance;
    }
    if (input.estimatedMinutes !== undefined) {
      data.estimatedMinutes = input.estimatedMinutes;
    }
    if (input.remainingMinutes !== undefined) {
      data.remainingMinutes = input.remainingMinutes;
    }
    if (input.status !== undefined) {
      data.status = input.status;
    }
    if (input.completedAt !== undefined) {
      data.completedAt = input.completedAt;
    }

    // Atomic workspace-scoped write. No read-then-write by id alone.
    const { count } = await this.prisma.task.updateMany({
      where: { id, workspaceId },
      data,
    });

    if (count === 0) {
      return null;
    }

    return this.findById(workspaceId, id);
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.task.deleteMany({
      where: { id, workspaceId },
    });

    return count > 0;
  }
}
