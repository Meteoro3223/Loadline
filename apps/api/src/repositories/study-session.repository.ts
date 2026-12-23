import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import type { SessionStatus } from "@loadline/shared";

export interface SessionSegmentRecord {
  id: string;
  startedAt: Date;
  endedAt: Date | null;
}

export interface StudySessionRecord {
  id: string;
  workspaceId: string;
  taskId: string;
  taskTitle: string;
  status: SessionStatus;
  startedAt: Date;
  endedAt: Date | null;
  segments: SessionSegmentRecord[];
}

const SESSION_SELECT = Prisma.validator<Prisma.StudySessionSelect>()({
  id: true,
  workspaceId: true,
  taskId: true,
  status: true,
  startedAt: true,
  endedAt: true,
  task: { select: { title: true } },
  segments: {
    select: { id: true, startedAt: true, endedAt: true },
    orderBy: [{ startedAt: "asc" }, { id: "asc" }],
  },
});

interface SessionRow {
  id: string;
  workspaceId: string;
  taskId: string;
  status: SessionStatus;
  startedAt: Date;
  endedAt: Date | null;
  task: { title: string };
  segments: SessionSegmentRecord[];
}

function toRecord(row: SessionRow): StudySessionRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    taskId: row.taskId,
    taskTitle: row.task.title,
    status: row.status,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    segments: row.segments,
  };
}

// Workspace isolation follows the repository pattern: `workspaceId` is the
// mandatory first parameter and appears in every `where`, including segment
// writes. Session mutations additionally take a per-workspace advisory lock
// inside a transaction (same lock key as the quota creates), so concurrent
// starts/pauses/stops serialize instead of racing; the partial unique
// indexes in the migration are the database backstop.
export class StudySessionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findOpen(workspaceId: string): Promise<StudySessionRecord | null> {
    const row = await this.prisma.studySession.findFirst({
      where: { workspaceId, status: { not: "COMPLETED" } },
      orderBy: [{ startedAt: "asc" }, { id: "asc" }],
      select: SESSION_SELECT,
    });
    return row === null ? null : toRecord(row);
  }

  async findById(workspaceId: string, id: string): Promise<StudySessionRecord | null> {
    const row = await this.prisma.studySession.findFirst({
      where: { id, workspaceId },
      select: SESSION_SELECT,
    });
    return row === null ? null : toRecord(row);
  }

  async listByTask(workspaceId: string, taskId: string): Promise<StudySessionRecord[]> {
    const rows = await this.prisma.studySession.findMany({
      where: { workspaceId, taskId },
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      select: SESSION_SELECT,
    });
    return rows.map(toRecord);
  }

  // Returns the created session, or the already-open one when the workspace
  // has a session in progress (the service turns that into a 409). The other
  // session is never closed silently.
  async start(
    workspaceId: string,
    taskId: string,
    now: Date,
  ): Promise<
    { created: true; session: StudySessionRecord } | { created: false; session: StudySessionRecord }
  > {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`;
      const open = await tx.studySession.findFirst({
        where: { workspaceId, status: { not: "COMPLETED" } },
        orderBy: [{ startedAt: "asc" }, { id: "asc" }],
        select: SESSION_SELECT,
      });
      if (open !== null) {
        return { created: false as const, session: toRecord(open) };
      }
      const created = await tx.studySession.create({
        data: {
          workspaceId,
          taskId,
          status: "ACTIVE",
          startedAt: now,
          segments: { create: { workspaceId, startedAt: now } },
        },
        select: SESSION_SELECT,
      });
      return { created: true as const, session: toRecord(created) };
    });
  }

  // Closes the open segment at `endedAt` and marks the session PAUSED.
  // Used by pause and by the orphan policy (P4-T2), which passes the cap.
  async pause(workspaceId: string, id: string, endedAt: Date): Promise<StudySessionRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`;
      await tx.studySegment.updateMany({
        where: { workspaceId, sessionId: id, endedAt: null },
        data: { endedAt },
      });
      const { count } = await tx.studySession.updateMany({
        where: { id, workspaceId, status: "ACTIVE" },
        data: { status: "PAUSED" },
      });
      if (count === 0) {
        return null;
      }
      const row = await tx.studySession.findFirst({
        where: { id, workspaceId },
        select: SESSION_SELECT,
      });
      return row === null ? null : toRecord(row);
    });
  }

  async resume(workspaceId: string, id: string, now: Date): Promise<StudySessionRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`;
      const { count } = await tx.studySession.updateMany({
        where: { id, workspaceId, status: "PAUSED" },
        data: { status: "ACTIVE" },
      });
      if (count === 0) {
        return null;
      }
      await tx.studySegment.create({
        data: { workspaceId, sessionId: id, startedAt: now },
      });
      const row = await tx.studySession.findFirst({
        where: { id, workspaceId },
        select: SESSION_SELECT,
      });
      return row === null ? null : toRecord(row);
    });
  }

  // Closes any open segment at `endedAt` (the orphan policy may have capped
  // it earlier; then there is simply no open segment) and completes the
  // session. The task's remaining time is updated by the service.
  async complete(
    workspaceId: string,
    id: string,
    endedAt: Date,
  ): Promise<StudySessionRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`;
      await tx.studySegment.updateMany({
        where: { workspaceId, sessionId: id, endedAt: null },
        data: { endedAt },
      });
      const { count } = await tx.studySession.updateMany({
        where: { id, workspaceId, status: { not: "COMPLETED" } },
        data: { status: "COMPLETED", endedAt },
      });
      if (count === 0) {
        return null;
      }
      const row = await tx.studySession.findFirst({
        where: { id, workspaceId },
        select: SESSION_SELECT,
      });
      return row === null ? null : toRecord(row);
    });
  }

  // A manual entry is a completed session with a single closed segment
  // ending now. It does not conflict with an open session: logging time
  // after the fact while a timer runs is the user's call.
  async createManual(
    workspaceId: string,
    taskId: string,
    startedAt: Date,
    endedAt: Date,
  ): Promise<StudySessionRecord> {
    const created = await this.prisma.studySession.create({
      data: {
        workspaceId,
        taskId,
        status: "COMPLETED",
        startedAt,
        endedAt,
        segments: { create: { workspaceId, startedAt, endedAt } },
      },
      select: SESSION_SELECT,
    });
    return toRecord(created);
  }
}
