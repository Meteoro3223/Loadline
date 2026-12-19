import { AVAILABILITY_WEEKDAYS, DEFAULT_AVAILABILITY_MINUTES } from "@loadline/shared";
import type { AvailabilityDto, UpdateAvailabilityInput } from "@loadline/shared";
import type {
  AvailabilityRecord,
  AvailabilityRepository,
} from "../repositories/availability.repository.js";

// Merges stored rows over the defaults, always returning the seven days in
// ISO order (1 = Monday ... 7 = Sunday). The DTO never carries `workspaceId`.
function toDto(rows: readonly AvailabilityRecord[]): AvailabilityDto {
  const minutesByWeekday = new Map(rows.map((row) => [row.weekday, row.minutes]));

  return {
    days: AVAILABILITY_WEEKDAYS.map((weekday) => ({
      weekday,
      minutes: minutesByWeekday.get(weekday) ?? DEFAULT_AVAILABILITY_MINUTES[weekday],
    })),
  };
}

export class AvailabilityService {
  constructor(private readonly availability: AvailabilityRepository) {}

  // Read-only: a workspace without stored rows gets the defaults and nothing
  // is persisted until it explicitly saves a week with PUT.
  async get(workspaceId: string): Promise<AvailabilityDto> {
    return toDto(await this.availability.list(workspaceId));
  }

  async replace(workspaceId: string, input: UpdateAvailabilityInput): Promise<AvailabilityDto> {
    const rows = await this.availability.replaceWeek(workspaceId, input.days);
    return toDto(rows);
  }
}
