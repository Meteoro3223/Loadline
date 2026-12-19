import { checkOverload, rankTasks } from "@loadline/core";
import type { Weekday, WeeklyAvailability } from "@loadline/core";
import { DEFAULT_AVAILABILITY_MINUTES } from "@loadline/shared";
import type { TodayDto } from "@loadline/shared";
import { NotFoundError } from "../errors.js";
import type { TaskRepository } from "../repositories/task.repository.js";
import type { WorkspaceRepository } from "../repositories/workspace.repository.js";
import type { AvailabilityService } from "./availability.service.js";
import { toTaskDto } from "./tasks.service.js";

// Builds the Today ranking: open tasks + weekly availability (stored rows
// merged over the defaults by AvailabilityService) + workspace timezone go
// into the pure engine from `core`; this service only loads, maps and
// serializes. The formula itself lives in `packages/core` (PLAN section 6).
export class TodayService {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly tasks: TaskRepository,
    private readonly availability: AvailabilityService,
    private readonly clock: () => Date,
  ) {}

  async get(workspaceId: string): Promise<TodayDto> {
    const now = this.clock();

    const workspace = await this.workspaces.findById(workspaceId);
    if (workspace === null) {
      // The session middleware resolved this id from the cookie, so a miss
      // means the workspace was deleted mid-request.
      throw new NotFoundError("Workspace");
    }

    const [openTasks, availabilityDto] = await Promise.all([
      this.tasks.listOpen(workspaceId),
      this.availability.get(workspaceId),
    ]);

    // AvailabilityService already merged defaults, so every weekday is
    // present; the fallback keeps the record total by construction.
    const minutesByWeekday: Record<Weekday, number> = { ...DEFAULT_AVAILABILITY_MINUTES };
    for (const day of availabilityDto.days) {
      minutesByWeekday[day.weekday] = day.minutes;
    }
    const weeklyAvailability: WeeklyAvailability = {
      minutesByWeekday,
      timezone: workspace.timezone,
    };

    const rankable = openTasks.map((task) => ({
      id: task.id,
      dueAt: task.dueAt,
      importance: task.importance,
      remainingMinutes: task.remainingMinutes,
      status: task.status,
    }));
    const ranked = rankTasks(rankable, weeklyAvailability, now);
    // Collective overload detection (P2-T10): same inputs as the ranking,
    // cumulative demand vs capacity per deadline. Detection only.
    const overload = checkOverload(rankable, weeklyAvailability, now);

    const tasksById = new Map(openTasks.map((task) => [task.id, task]));

    return {
      generatedAt: now.toISOString(),
      timezone: workspace.timezone,
      overload: {
        feasible: overload.feasible,
        deficitMinutes: overload.deficitMinutes,
        deadline: overload.deadline?.toISOString() ?? null,
        demandMinutes: overload.demandMinutes,
        capacityMinutes: overload.capacityMinutes,
      },
      items: ranked.map((entry) => {
        const task = tasksById.get(entry.taskId);
        if (task === undefined) {
          // The engine only ranks tasks it was given; this cannot happen
          // unless the mapping above changes.
          throw new Error(`Ranked task ${entry.taskId} was not in the loaded open tasks`);
        }
        return {
          task: toTaskDto(task),
          rank: entry.rank,
          tier: entry.tier,
          pressure: entry.pressure,
          noCapacity: entry.noCapacity,
          importanceWeight: entry.importanceWeight,
          score: entry.score,
          availableMinutes: entry.availableMinutes,
          daysUntilDue: entry.daysUntilDue,
          reasons: [...entry.reasons],
        };
      }),
    };
  }
}
