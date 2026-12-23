import type { ManualSessionInput, SessionDto, StopSessionInput, TaskDto } from "@loadline/shared";
import { DEFAULT_SESSION_MAX_SEGMENT_MINUTES } from "../config/sessions.js";
import { ConflictError, NotFoundError } from "../errors.js";
import type {
  SessionSegmentRecord,
  StudySessionRecord,
  StudySessionRepository,
} from "../repositories/study-session.repository.js";
import type { TaskRepository } from "../repositories/task.repository.js";
import { toTaskDto } from "./tasks.service.js";

const MINUTE_MS = 60_000;

// Whole minutes worked across segments. The open segment counts up to `now`;
// sub-minute remainders are summed before flooring so short pauses do not
// each lose their partial minute.
export function workedMinutes(segments: readonly SessionSegmentRecord[], now: Date): number {
  let totalMs = 0;
  for (const segment of segments) {
    const end = segment.endedAt ?? now;
    totalMs += Math.max(0, end.getTime() - segment.startedAt.getTime());
  }
  return Math.floor(totalMs / MINUTE_MS);
}

// P4-T3 proposal: what remains after this session, never below zero. The
// user may confirm or correct it on stop; accepting is one tap (or no body
// at all), never a form.
export function proposeRemainingMinutes(remainingMinutes: number, worked: number): number {
  return Math.max(0, remainingMinutes - worked);
}

// P4-T2 orphan policy: an open segment older than the cap is closed at the
// cap. Returns the instant to close it at, or null when it is not orphaned.
export function orphanCapInstant(
  segments: readonly SessionSegmentRecord[],
  now: Date,
  maxSegmentMinutes: number,
): Date | null {
  const open = segments.find((segment) => segment.endedAt === null);
  if (open === undefined) {
    return null;
  }
  const cap = new Date(open.startedAt.getTime() + maxSegmentMinutes * MINUTE_MS);
  return now.getTime() > cap.getTime() ? cap : null;
}

export function toSessionDto(session: StudySessionRecord, now: Date): SessionDto {
  return {
    id: session.id,
    taskId: session.taskId,
    taskTitle: session.taskTitle,
    status: session.status,
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt === null ? null : session.endedAt.toISOString(),
    workedMinutes: workedMinutes(session.segments, now),
    segments: session.segments.map((segment) => ({
      startedAt: segment.startedAt.toISOString(),
      endedAt: segment.endedAt === null ? null : segment.endedAt.toISOString(),
    })),
  };
}

type TaskStore = Pick<TaskRepository, "findById" | "update">;

export class StudySessionsService {
  constructor(
    private readonly sessions: StudySessionRepository,
    private readonly tasks: TaskStore,
    private readonly clock: () => Date,
    private readonly maxSegmentMinutes: number = DEFAULT_SESSION_MAX_SEGMENT_MINUTES,
  ) {}

  async start(workspaceId: string, taskId: string): Promise<SessionDto> {
    const now = this.clock();
    await this.assertTaskWorkable(workspaceId, taskId);
    // An orphaned open session is capped and paused first; it still counts
    // as open, so the start below conflicts instead of silently replacing it.
    const open = await this.sessions.findOpen(workspaceId);
    if (open !== null) {
      await this.applyOrphanPolicy(workspaceId, open, now);
    }
    const result = await this.sessions.start(workspaceId, taskId, now);
    if (!result.created) {
      throw new ConflictError(
        "SESSION_ALREADY_ACTIVE",
        "A study session is already open in this workspace. Stop it before starting another.",
        { session: toSessionDto(result.session, now) },
      );
    }
    return toSessionDto(result.session, now);
  }

  async pause(workspaceId: string, sessionId: string): Promise<SessionDto> {
    const now = this.clock();
    const session = await this.getSession(workspaceId, sessionId);
    const capped = await this.applyOrphanPolicy(workspaceId, session, now);
    if (capped !== null) {
      return toSessionDto(capped, now);
    }
    if (session.status !== "ACTIVE") {
      throw new ConflictError("SESSION_NOT_ACTIVE", "Only an active session can be paused.");
    }
    const paused = await this.sessions.pause(workspaceId, sessionId, now);
    if (paused === null) {
      throw new ConflictError("SESSION_NOT_ACTIVE", "Only an active session can be paused.");
    }
    return toSessionDto(paused, now);
  }

  async resume(workspaceId: string, sessionId: string): Promise<SessionDto> {
    const now = this.clock();
    const session = await this.getSession(workspaceId, sessionId);
    // An orphaned session is capped and left PAUSED by the policy; resuming
    // it in the same call is the interrupted-session recovery path, so the
    // capped result counts as paused here instead of conflicting.
    const capped = await this.applyOrphanPolicy(workspaceId, session, now);
    if (capped === null && session.status !== "PAUSED") {
      throw new ConflictError("SESSION_NOT_PAUSED", "Only a paused session can be resumed.");
    }
    const resumed = await this.sessions.resume(workspaceId, sessionId, now);
    if (resumed === null) {
      throw new ConflictError("SESSION_NOT_PAUSED", "Only a paused session can be resumed.");
    }
    return toSessionDto(resumed, now);
  }

  async stop(
    workspaceId: string,
    sessionId: string,
    input: StopSessionInput,
  ): Promise<{ session: SessionDto; task: TaskDto }> {
    const now = this.clock();
    const session = await this.getSession(workspaceId, sessionId);
    if (session.status === "COMPLETED") {
      throw new ConflictError("SESSION_ALREADY_COMPLETED", "This session is already completed.");
    }
    // Cap an orphaned segment first so worked time never inflates, then
    // complete at `now` (the session end; the segment keeps its capped end).
    await this.applyOrphanPolicy(workspaceId, session, now);
    const completed = await this.sessions.complete(workspaceId, sessionId, now);
    if (completed === null) {
      throw new ConflictError("SESSION_ALREADY_COMPLETED", "This session is already completed.");
    }
    const task = await this.applyRemaining(workspaceId, completed, input.remainingMinutes, now);
    return { session: toSessionDto(completed, now), task };
  }

  async manual(
    workspaceId: string,
    taskId: string,
    input: ManualSessionInput,
  ): Promise<{ session: SessionDto; task: TaskDto }> {
    const now = this.clock();
    await this.assertTaskWorkable(workspaceId, taskId);
    const startedAt = new Date(now.getTime() - input.minutes * MINUTE_MS);
    const created = await this.sessions.createManual(workspaceId, taskId, startedAt, now);
    const task = await this.applyRemaining(workspaceId, created, input.remainingMinutes, now);
    return { session: toSessionDto(created, now), task };
  }

  async active(workspaceId: string): Promise<SessionDto | null> {
    const now = this.clock();
    const open = await this.sessions.findOpen(workspaceId);
    if (open === null) {
      return null;
    }
    const capped = await this.applyOrphanPolicy(workspaceId, open, now);
    return toSessionDto(capped ?? open, now);
  }

  async listByTask(workspaceId: string, taskId: string): Promise<SessionDto[]> {
    const now = this.clock();
    const task = await this.tasks.findById(workspaceId, taskId);
    if (task === null) {
      throw new NotFoundError("Task");
    }
    const rows = await this.sessions.listByTask(workspaceId, taskId);
    const result: SessionDto[] = [];
    for (const row of rows) {
      const capped =
        row.status === "COMPLETED" ? null : await this.applyOrphanPolicy(workspaceId, row, now);
      result.push(toSessionDto(capped ?? row, now));
    }
    return result;
  }

  private async getSession(workspaceId: string, sessionId: string): Promise<StudySessionRecord> {
    const session = await this.sessions.findById(workspaceId, sessionId);
    if (session === null) {
      throw new NotFoundError("Study session");
    }
    return session;
  }

  // Sessions on a completed task would corrupt estimated-vs-real history and
  // the remaining proposal; reopen the task first.
  private async assertTaskWorkable(workspaceId: string, taskId: string): Promise<void> {
    const task = await this.tasks.findById(workspaceId, taskId);
    if (task === null) {
      throw new NotFoundError("Task");
    }
    if (task.status === "DONE") {
      throw new ConflictError(
        "TASK_ALREADY_COMPLETED",
        "Cannot log a study session on a completed task. Reopen it first.",
      );
    }
  }

  // Returns the capped (now PAUSED) session when the orphan policy fired.
  private async applyOrphanPolicy(
    workspaceId: string,
    session: StudySessionRecord,
    now: Date,
  ): Promise<StudySessionRecord | null> {
    if (session.status !== "ACTIVE") {
      return null;
    }
    const cap = orphanCapInstant(session.segments, now, this.maxSegmentMinutes);
    if (cap === null) {
      return null;
    }
    return this.sessions.pause(workspaceId, session.id, cap);
  }

  // Applies the confirmed/corrected remaining time, or the proposal when the
  // client sent none. Reaching zero does not complete the task: completing
  // stays an explicit action, exactly as in the tasks API.
  private async applyRemaining(
    workspaceId: string,
    session: StudySessionRecord,
    confirmed: number | undefined,
    now: Date,
  ): Promise<TaskDto> {
    const task = await this.tasks.findById(workspaceId, session.taskId);
    if (task === null) {
      throw new NotFoundError("Task");
    }
    const remaining =
      confirmed ??
      proposeRemainingMinutes(task.remainingMinutes, workedMinutes(session.segments, now));
    const updated = await this.tasks.update(workspaceId, session.taskId, {
      remainingMinutes: remaining,
    });
    if (updated === null) {
      throw new NotFoundError("Task");
    }
    return toTaskDto(updated);
  }
}
