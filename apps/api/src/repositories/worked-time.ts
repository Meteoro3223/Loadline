import type { PrismaClient } from "@prisma/client";

// Estimated-vs-real aggregation (P4-T5). Real time is the sum of *closed*
// study segments only: a session still running does not move the figure
// until it pauses or stops, so lists never tick on their own. Partial
// minutes are summed as seconds before flooring, matching the session DTO.
// Every query is workspace-scoped on both tables, and each aggregate covers
// a whole page of ids in one query (no N+1).

/** Whole minutes from summed segment seconds; never negative. */
export function wholeMinutesFromSeconds(seconds: number): number {
  return Math.max(0, Math.floor(seconds / 60));
}

export async function workedMinutesByTaskId(
  prisma: PrismaClient,
  workspaceId: string,
  taskIds: readonly string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (taskIds.length === 0) {
    return result;
  }
  const rows = await prisma.$queryRaw<{ taskId: string; seconds: number }[]>`
    SELECT s."taskId" AS "taskId",
           COALESCE(SUM(EXTRACT(EPOCH FROM (seg."endedAt" - seg."startedAt"))), 0)::float8 AS "seconds"
    FROM "StudySegment" seg
    JOIN "StudySession" s ON s."id" = seg."sessionId"
    WHERE seg."workspaceId" = ${workspaceId}
      AND s."workspaceId" = ${workspaceId}
      AND seg."endedAt" IS NOT NULL
      AND s."taskId" = ANY(${[...taskIds]}::text[])
    GROUP BY s."taskId"`;
  for (const row of rows) {
    result.set(row.taskId, wholeMinutesFromSeconds(row.seconds));
  }
  return result;
}

export interface CourseTimeTotals {
  estimatedMinutes: number;
  workedMinutes: number;
}

export async function timeTotalsByCourseId(
  prisma: PrismaClient,
  workspaceId: string,
  courseIds: readonly string[],
): Promise<Map<string, CourseTimeTotals>> {
  const result = new Map<string, CourseTimeTotals>();
  if (courseIds.length === 0) {
    return result;
  }
  const [estimated, worked] = await Promise.all([
    prisma.task.groupBy({
      by: ["courseId"],
      where: { workspaceId, courseId: { in: [...courseIds] } },
      _sum: { estimatedMinutes: true },
    }),
    prisma.$queryRaw<{ courseId: string; seconds: number }[]>`
      SELECT t."courseId" AS "courseId",
             COALESCE(SUM(EXTRACT(EPOCH FROM (seg."endedAt" - seg."startedAt"))), 0)::float8 AS "seconds"
      FROM "StudySegment" seg
      JOIN "StudySession" s ON s."id" = seg."sessionId"
      JOIN "Task" t ON t."id" = s."taskId"
      WHERE seg."workspaceId" = ${workspaceId}
        AND s."workspaceId" = ${workspaceId}
        AND t."workspaceId" = ${workspaceId}
        AND seg."endedAt" IS NOT NULL
        AND t."courseId" = ANY(${[...courseIds]}::text[])
      GROUP BY t."courseId"`,
  ]);
  for (const row of estimated) {
    if (row.courseId !== null) {
      result.set(row.courseId, {
        estimatedMinutes: row._sum.estimatedMinutes ?? 0,
        workedMinutes: 0,
      });
    }
  }
  for (const row of worked) {
    const totals = result.get(row.courseId) ?? { estimatedMinutes: 0, workedMinutes: 0 };
    totals.workedMinutes = wholeMinutesFromSeconds(row.seconds);
    result.set(row.courseId, totals);
  }
  return result;
}
