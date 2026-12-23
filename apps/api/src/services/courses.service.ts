import type { CourseDto, CreateCourseInput, UpdateCourseInput } from "@loadline/shared";
import { NotFoundError, QuotaExceededError } from "../errors.js";
import { DEFAULT_API_LIMITS } from "../config/limits.js";
import type { CourseRecord, CourseRepository } from "../repositories/course.repository.js";

export type ArchivedFilter = "active" | "archived" | "all";

// The DTO never carries `workspaceId`; ownership stays server-side.
function toDto(course: CourseRecord): CourseDto {
  return {
    id: course.id,
    name: course.name,
    code: course.code,
    color: course.color,
    archivedAt: course.archivedAt === null ? null : course.archivedAt.toISOString(),
    estimatedMinutes: course.estimatedMinutes,
    workedMinutes: course.workedMinutes,
  };
}

export class CoursesService {
  constructor(
    private readonly courses: CourseRepository,
    private readonly clock: () => Date,
    private readonly maxCourses: number = DEFAULT_API_LIMITS.maxCoursesPerWorkspace,
  ) {}

  async list(workspaceId: string, filter: ArchivedFilter): Promise<CourseDto[]> {
    const rows = await this.courses.list(workspaceId, filter);
    return rows.map(toDto);
  }

  async create(workspaceId: string, input: CreateCourseInput): Promise<CourseDto> {
    const created = await this.courses.createWithinQuota(workspaceId, this.maxCourses, {
      name: input.name,
      code: input.code ?? null,
      color: input.color,
    });
    if (created === null) {
      throw new QuotaExceededError("courses", this.maxCourses);
    }
    return toDto(created);
  }

  async update(workspaceId: string, id: string, input: UpdateCourseInput): Promise<CourseDto> {
    const updated = await this.courses.update(workspaceId, id, {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.code === undefined ? {} : { code: input.code }),
      ...(input.color === undefined ? {} : { color: input.color }),
      // The client states intent (`archived`); the server owns the timestamp.
      ...(input.archived === undefined ? {} : { archivedAt: input.archived ? this.clock() : null }),
    });

    if (updated === null) {
      throw new NotFoundError("Course");
    }

    return toDto(updated);
  }

  async delete(workspaceId: string, id: string): Promise<void> {
    const deleted = await this.courses.delete(workspaceId, id);
    if (!deleted) {
      throw new NotFoundError("Course");
    }
  }
}
