import type { PrismaClient } from "@prisma/client";

export interface AvailabilityRecord {
  workspaceId: string;
  weekday: number;
  minutes: number;
}

// Input days deliberately have no `workspaceId`: it always comes from the
// authenticated parameter, never from the caller's payload.
export interface AvailabilityDayInput {
  weekday: number;
  minutes: number;
}

const AVAILABILITY_SELECT = {
  workspaceId: true,
  weekday: true,
  minutes: true,
} as const;

// Pattern for every workspace-owned repository:
// - `workspaceId` is the mandatory first parameter;
// - every query includes it in `where`, including writes;
// - rows from another workspace are never read or touched.
export class AvailabilityRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async list(workspaceId: string): Promise<AvailabilityRecord[]> {
    return this.prisma.availability.findMany({
      where: { workspaceId },
      orderBy: { weekday: "asc" },
      select: AVAILABILITY_SELECT,
    });
  }

  // Replaces the whole week atomically: one upsert per day on the
  // `workspaceId + weekday` unique key, all inside a single transaction so a
  // failure halfway cannot leave a week mixing old and new values.
  async replaceWeek(
    workspaceId: string,
    days: readonly AvailabilityDayInput[],
  ): Promise<AvailabilityRecord[]> {
    const sorted = [...days].sort((a, b) => a.weekday - b.weekday);

    return this.prisma.$transaction(
      sorted.map((day) =>
        this.prisma.availability.upsert({
          where: { workspaceId_weekday: { workspaceId, weekday: day.weekday } },
          create: { workspaceId, weekday: day.weekday, minutes: day.minutes },
          update: { minutes: day.minutes },
          select: AVAILABILITY_SELECT,
        }),
      ),
    );
  }
}
