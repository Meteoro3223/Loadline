import type { Prisma, PrismaClient } from "@prisma/client";
import { timeTotalsByCourseId } from "./worked-time.js";

export interface CourseRecord {
  id: string;
  workspaceId: string;
  name: string;
  code: string | null;
  color: string;
  archivedAt: Date | null;
  // Estimated vs. real totals across the course's tasks (P4-T5), computed by
  // the repository aggregate; worked time counts closed segments only.
  estimatedMinutes: number;
  workedMinutes: number;
}

// Input types deliberately have no `workspaceId`: it always comes from the
// authenticated parameter, never from the caller's payload.
export interface CreateCourseInput {
  name: string;
  code?: string | null;
  color: string;
}

export interface UpdateCourseInput {
  name?: string;
  code?: string | null;
  color?: string;
  archivedAt?: Date | null;
}

const COURSE_SELECT = {
  id: true,
  workspaceId: true,
  name: true,
  code: true,
  color: true,
  archivedAt: true,
} as const;

type CourseRow = Omit<CourseRecord, "estimatedMinutes" | "workedMinutes">;

async function withTimeTotals(
  prisma: PrismaClient,
  workspaceId: string,
  rows: CourseRow[],
): Promise<CourseRecord[]> {
  const totals = await timeTotalsByCourseId(
    prisma,
    workspaceId,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    ...row,
    estimatedMinutes: totals.get(row.id)?.estimatedMinutes ?? 0,
    workedMinutes: totals.get(row.id)?.workedMinutes ?? 0,
  }));
}

// Pattern for every workspace-owned repository:
// - `workspaceId` is the mandatory first parameter;
// - every query includes it in `where`, including update and delete;
// - a row from another workspace is indistinguishable from a missing row.
export class CourseRepository {
  constructor(private readonly prisma: PrismaClient) {}

  // `archived` narrows by archive state; omitting it lists everything.
  async list(
    workspaceId: string,
    archived?: "active" | "archived" | "all",
  ): Promise<CourseRecord[]> {
    const rows = await this.prisma.course.findMany({
      where: {
        workspaceId,
        ...(archived === "active" ? { archivedAt: null } : {}),
        ...(archived === "archived" ? { archivedAt: { not: null } } : {}),
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: COURSE_SELECT,
    });
    return withTimeTotals(this.prisma, workspaceId, rows);
  }

  async findById(workspaceId: string, id: string): Promise<CourseRecord | null> {
    const row = await this.prisma.course.findFirst({
      where: { id, workspaceId },
      select: COURSE_SELECT,
    });
    if (row === null) {
      return null;
    }
    const [record] = await withTimeTotals(this.prisma, workspaceId, [row]);
    return record ?? null;
  }

  async create(workspaceId: string, input: CreateCourseInput): Promise<CourseRecord> {
    const created = await this.prisma.course.create({
      // `workspaceId` comes only from the parameter. Any extra runtime
      // property in `input` is ignored because the data object is explicit.
      data: {
        workspaceId,
        name: input.name,
        code: input.code ?? null,
        color: input.color,
      },
      select: COURSE_SELECT,
    });
    return { ...created, estimatedMinutes: 0, workedMinutes: 0 };
  }

  async count(workspaceId: string): Promise<number> {
    return this.prisma.course.count({ where: { workspaceId } });
  }

  // Quota-checked create (P3-T2): returns null when the workspace already
  // holds `limit` courses. A per-workspace advisory lock inside the
  // transaction serialises concurrent creates, so two simultaneous requests
  // cannot both pass the count check and overshoot the quota. The demo seed
  // deliberately bypasses this (it writes through DemoRepository).
  async createWithinQuota(
    workspaceId: string,
    limit: number,
    input: CreateCourseInput,
  ): Promise<CourseRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`;
      const count = await tx.course.count({ where: { workspaceId } });
      if (count >= limit) {
        return null;
      }
      const created = await tx.course.create({
        data: {
          workspaceId,
          name: input.name,
          code: input.code ?? null,
          color: input.color,
        },
        select: COURSE_SELECT,
      });
      return { ...created, estimatedMinutes: 0, workedMinutes: 0 };
    });
  }

  async update(
    workspaceId: string,
    id: string,
    input: UpdateCourseInput,
  ): Promise<CourseRecord | null> {
    const data: Prisma.CourseUpdateManyMutationInput = {};
    if (input.name !== undefined) {
      data.name = input.name;
    }
    if (input.code !== undefined) {
      data.code = input.code;
    }
    if (input.color !== undefined) {
      data.color = input.color;
    }
    if (input.archivedAt !== undefined) {
      data.archivedAt = input.archivedAt;
    }

    // Atomic workspace-scoped write. No read-then-write by id alone.
    const { count } = await this.prisma.course.updateMany({
      where: { id, workspaceId },
      data,
    });

    if (count === 0) {
      return null;
    }

    return this.findById(workspaceId, id);
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.course.deleteMany({
      where: { id, workspaceId },
    });

    return count > 0;
  }
}
