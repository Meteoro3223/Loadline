import type { CreateTaskInput, ListTasksQuery, TaskDto, UpdateTaskInput } from "@loadline/shared";
import { NotFoundError, QuotaExceededError } from "../errors.js";
import { DEFAULT_API_LIMITS } from "../config/limits.js";
import type { CourseRepository } from "../repositories/course.repository.js";
import type {
  TaskRecord,
  TaskRepository,
  UpdateTaskRecordInput,
} from "../repositories/task.repository.js";

// The DTO never carries `workspaceId`; ownership stays server-side. Exported
// so the Today service maps ranked tasks exactly like the tasks API does.
export function toTaskDto(task: TaskRecord): TaskDto {
  return {
    id: task.id,
    courseId: task.courseId,
    title: task.title,
    description: task.description,
    type: task.type,
    importance: task.importance,
    dueAt: task.dueAt.toISOString(),
    estimatedMinutes: task.estimatedMinutes,
    remainingMinutes: task.remainingMinutes,
    workedMinutes: task.workedMinutes,
    status: task.status,
    completedAt: task.completedAt === null ? null : task.completedAt.toISOString(),
    createdAt: task.createdAt.toISOString(),
  };
}

export class TasksService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly courses: CourseRepository,
    private readonly clock: () => Date,
    private readonly maxTasks: number = DEFAULT_API_LIMITS.maxTasksPerWorkspace,
  ) {}

  async list(workspaceId: string, query: ListTasksQuery): Promise<TaskDto[]> {
    const rows = await this.tasks.list(workspaceId, {
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.courseId === undefined ? {} : { courseId: query.courseId }),
      sort: query.sort,
    });
    return rows.map(toTaskDto);
  }

  async get(workspaceId: string, id: string): Promise<TaskDto> {
    const task = await this.tasks.findById(workspaceId, id);
    if (task === null) {
      throw new NotFoundError("Task");
    }
    return toTaskDto(task);
  }

  async create(workspaceId: string, input: CreateTaskInput): Promise<TaskDto> {
    const courseId = input.courseId ?? null;
    await this.assertCourseInWorkspace(workspaceId, courseId);

    const created = await this.tasks.createWithinQuota(workspaceId, this.maxTasks, {
      courseId,
      title: input.title,
      description: input.description ?? null,
      type: input.type,
      dueAt: new Date(input.dueAt),
      importance: input.importance,
      estimatedMinutes: input.estimatedMinutes,
      // A new task owes its full estimate unless told otherwise.
      remainingMinutes: input.remainingMinutes ?? input.estimatedMinutes,
      status: "TODO",
    });
    if (created === null) {
      throw new QuotaExceededError("tasks", this.maxTasks);
    }
    return toTaskDto(created);
  }

  async update(workspaceId: string, id: string, input: UpdateTaskInput): Promise<TaskDto> {
    const existing = await this.tasks.findById(workspaceId, id);
    if (existing === null) {
      throw new NotFoundError("Task");
    }
    if (input.courseId !== undefined) {
      await this.assertCourseInWorkspace(workspaceId, input.courseId);
    }

    const patch: UpdateTaskRecordInput = {
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.description === undefined ? {} : { description: input.description }),
      ...(input.courseId === undefined ? {} : { courseId: input.courseId }),
      ...(input.type === undefined ? {} : { type: input.type }),
      ...(input.importance === undefined ? {} : { importance: input.importance }),
      ...(input.dueAt === undefined ? {} : { dueAt: new Date(input.dueAt) }),
      ...(input.estimatedMinutes === undefined ? {} : { estimatedMinutes: input.estimatedMinutes }),
      ...(input.remainingMinutes === undefined ? {} : { remainingMinutes: input.remainingMinutes }),
    };

    // Status transitions own their side effects; the client states intent.
    if (input.status === "DONE") {
      patch.status = "DONE";
      // Completing always zeroes the remaining work, whatever was sent.
      patch.remainingMinutes = 0;
      // Idempotent: re-completing keeps the original completion time.
      patch.completedAt = existing.status === "DONE" ? existing.completedAt : this.clock();
    } else if (input.status !== undefined) {
      // Reopening (or moving between open states) clears completion.
      patch.status = input.status;
      patch.completedAt = null;
      if (existing.status === "DONE" && input.remainingMinutes === undefined) {
        // A reopened task owes its estimate again unless told otherwise.
        patch.remainingMinutes = input.estimatedMinutes ?? existing.estimatedMinutes;
      }
    } else if (
      existing.status === "DONE" &&
      input.remainingMinutes !== undefined &&
      input.remainingMinutes > 0
    ) {
      // Giving a completed task work to do again reopens it.
      patch.status = "TODO";
      patch.completedAt = null;
    }

    const updated = await this.tasks.update(workspaceId, id, patch);
    if (updated === null) {
      throw new NotFoundError("Task");
    }
    return toTaskDto(updated);
  }

  async delete(workspaceId: string, id: string): Promise<void> {
    const deleted = await this.tasks.delete(workspaceId, id);
    if (!deleted) {
      throw new NotFoundError("Task");
    }
  }

  // A course from another workspace is indistinguishable from a missing one.
  private async assertCourseInWorkspace(
    workspaceId: string,
    courseId: string | null,
  ): Promise<void> {
    if (courseId === null) {
      return;
    }
    const course = await this.courses.findById(workspaceId, courseId);
    if (course === null) {
      throw new NotFoundError("Course");
    }
  }
}
