import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError } from "../errors.js";
import type {
  StudySessionRecord,
  StudySessionRepository,
} from "../repositories/study-session.repository.js";
import type { TaskRecord } from "../repositories/task.repository.js";
import {
  orphanCapInstant,
  proposeRemainingMinutes,
  StudySessionsService,
  workedMinutes,
} from "./study-sessions.service.js";

const WS = "workspace-1";
const TASK_ID = "00000000-0000-4000-8000-000000000001";
const T0 = new Date("2030-01-01T09:00:00.000Z");
const minutes = (n: number): Date => new Date(T0.getTime() + n * 60_000);

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: TASK_ID,
    workspaceId: WS,
    courseId: null,
    title: "Práctica",
    description: null,
    type: "PROJECT",
    dueAt: minutes(60 * 24),
    importance: "HIGH",
    estimatedMinutes: 240,
    remainingMinutes: 240,
    workedMinutes: 0,
    status: "TODO",
    completedAt: null,
    createdAt: T0,
    ...overrides,
  };
}

// In-memory stand-in with the same semantics as the Prisma repository
// (one open session per workspace, segment close/open on pause/resume).
class FakeSessions {
  rows: StudySessionRecord[] = [];
  private seq = 0;

  async findOpen(workspaceId: string): Promise<StudySessionRecord | null> {
    return this.rows.find((r) => r.workspaceId === workspaceId && r.status !== "COMPLETED") ?? null;
  }
  async findById(workspaceId: string, id: string): Promise<StudySessionRecord | null> {
    return this.rows.find((r) => r.workspaceId === workspaceId && r.id === id) ?? null;
  }
  async listByTask(workspaceId: string, taskId: string): Promise<StudySessionRecord[]> {
    return this.rows.filter((r) => r.workspaceId === workspaceId && r.taskId === taskId);
  }
  async start(workspaceId: string, taskId: string, now: Date) {
    const open = await this.findOpen(workspaceId);
    if (open !== null) {
      return { created: false as const, session: open };
    }
    const session: StudySessionRecord = {
      id: `session-${++this.seq}`,
      workspaceId,
      taskId,
      taskTitle: "Práctica",
      status: "ACTIVE",
      startedAt: now,
      endedAt: null,
      segments: [{ id: `seg-${this.seq}`, startedAt: now, endedAt: null }],
    };
    this.rows.push(session);
    return { created: true as const, session };
  }
  async pause(workspaceId: string, id: string, endedAt: Date) {
    const session = await this.findById(workspaceId, id);
    if (session === null || session.status !== "ACTIVE") return null;
    for (const segment of session.segments) {
      if (segment.endedAt === null) segment.endedAt = endedAt;
    }
    session.status = "PAUSED";
    return session;
  }
  async resume(workspaceId: string, id: string, now: Date) {
    const session = await this.findById(workspaceId, id);
    if (session === null || session.status !== "PAUSED") return null;
    session.status = "ACTIVE";
    session.segments.push({ id: `seg-${++this.seq}`, startedAt: now, endedAt: null });
    return session;
  }
  async complete(workspaceId: string, id: string, endedAt: Date) {
    const session = await this.findById(workspaceId, id);
    if (session === null || session.status === "COMPLETED") return null;
    for (const segment of session.segments) {
      if (segment.endedAt === null) segment.endedAt = endedAt;
    }
    session.status = "COMPLETED";
    session.endedAt = endedAt;
    return session;
  }
  async createManual(workspaceId: string, taskId: string, startedAt: Date, endedAt: Date) {
    const session: StudySessionRecord = {
      id: `session-${++this.seq}`,
      workspaceId,
      taskId,
      taskTitle: "Práctica",
      status: "COMPLETED",
      startedAt,
      endedAt,
      segments: [{ id: `seg-${this.seq}`, startedAt, endedAt }],
    };
    this.rows.push(session);
    return session;
  }
}

function makeService(now: { value: Date }, task: TaskRecord = makeTask()) {
  const sessions = new FakeSessions();
  const tasks = {
    findById: async (workspaceId: string, id: string) =>
      workspaceId === WS && id === task.id ? task : null,
    update: async (_workspaceId: string, _id: string, input: { remainingMinutes?: number }) => {
      if (input.remainingMinutes !== undefined) task.remainingMinutes = input.remainingMinutes;
      return task;
    },
  };
  const service = new StudySessionsService(
    sessions as unknown as StudySessionRepository,
    tasks,
    () => now.value,
    720,
  );
  return { service, sessions, task };
}

describe("workedMinutes / proposal / orphan cap (pure)", () => {
  it("sums closed segments and the open one up to now, flooring once", () => {
    const segments = [
      { id: "a", startedAt: minutes(0), endedAt: minutes(25) },
      { id: "b", startedAt: minutes(30), endedAt: null },
    ];
    expect(workedMinutes(segments, minutes(55))).toBe(50);
    expect(workedMinutes([], minutes(55))).toBe(0);
  });

  it("proposes remaining minus worked, floored at zero", () => {
    expect(proposeRemainingMinutes(240, 50)).toBe(190);
    expect(proposeRemainingMinutes(30, 50)).toBe(0);
  });

  it("caps an open segment older than the limit at start + cap", () => {
    const segments = [{ id: "a", startedAt: minutes(0), endedAt: null }];
    expect(orphanCapInstant(segments, minutes(719), 720)).toBeNull();
    expect(orphanCapInstant(segments, minutes(721), 720)).toEqual(minutes(720));
    expect(
      orphanCapInstant(
        [{ id: "a", startedAt: minutes(0), endedAt: minutes(10) }],
        minutes(9999),
        720,
      ),
    ).toBeNull();
  });
});

describe("StudySessionsService", () => {
  it("starts, pauses, resumes and stops, applying the proposal by default", async () => {
    const now = { value: minutes(0) };
    const { service, task } = makeService(now);

    const started = await service.start(WS, TASK_ID);
    expect(started.status).toBe("ACTIVE");
    expect(started.taskTitle).toBe("Práctica");

    now.value = minutes(25);
    const paused = await service.pause(WS, started.id);
    expect(paused.status).toBe("PAUSED");
    expect(paused.workedMinutes).toBe(25);

    now.value = minutes(40);
    const resumed = await service.resume(WS, started.id);
    expect(resumed.status).toBe("ACTIVE");
    expect(resumed.segments).toHaveLength(2);

    now.value = minutes(65);
    const { session, task: updated } = await service.stop(WS, started.id, {});
    expect(session.status).toBe("COMPLETED");
    expect(session.workedMinutes).toBe(50);
    expect(updated.remainingMinutes).toBe(190);
    expect(task.status).toBe("TODO");
  });

  it("honours a confirmed remaining time and never auto-completes at zero", async () => {
    const now = { value: minutes(0) };
    const { service } = makeService(now);
    const started = await service.start(WS, TASK_ID);
    now.value = minutes(30);
    const { task } = await service.stop(WS, started.id, { remainingMinutes: 0 });
    expect(task.remainingMinutes).toBe(0);
    expect(task.status).toBe("TODO");
    expect(task.completedAt).toBeNull();
  });

  it("conflicts with SESSION_ALREADY_ACTIVE and carries the open session", async () => {
    const now = { value: minutes(0) };
    const { service } = makeService(now);
    const first = await service.start(WS, TASK_ID);
    const error = await service.start(WS, TASK_ID).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictError);
    const conflict = error as ConflictError;
    expect(conflict.statusCode).toBe(409);
    expect(conflict.code).toBe("SESSION_ALREADY_ACTIVE");
    expect((conflict.details as { session: { id: string } }).session.id).toBe(first.id);
  });

  it("caps an orphaned segment at 12 h and leaves the session paused", async () => {
    const now = { value: minutes(0) };
    const { service } = makeService(now);
    const started = await service.start(WS, TASK_ID);
    now.value = minutes(60 * 20);
    const active = await service.active(WS);
    expect(active?.status).toBe("PAUSED");
    expect(active?.workedMinutes).toBe(720);
    expect(active?.segments[0]?.endedAt).toBe(minutes(720).toISOString());

    // Stopping afterwards counts only the capped time.
    const { session, task } = await service.stop(WS, started.id, {});
    expect(session.workedMinutes).toBe(720);
    expect(task.remainingMinutes).toBe(0);
  });

  it("registers a manual session ending now and applies the proposal", async () => {
    const now = { value: minutes(100) };
    const { service } = makeService(now);
    const { session, task } = await service.manual(WS, TASK_ID, { minutes: 45 });
    expect(session.status).toBe("COMPLETED");
    expect(session.workedMinutes).toBe(45);
    expect(session.endedAt).toBe(minutes(100).toISOString());
    expect(task.remainingMinutes).toBe(195);
  });

  it("rejects wrong-state transitions and completed tasks", async () => {
    const now = { value: minutes(0) };
    const { service } = makeService(now);
    const started = await service.start(WS, TASK_ID);
    await expect(service.resume(WS, started.id)).rejects.toMatchObject({
      code: "SESSION_NOT_PAUSED",
    });
    await service.pause(WS, started.id);
    await expect(service.pause(WS, started.id)).rejects.toMatchObject({
      code: "SESSION_NOT_ACTIVE",
    });
    await service.stop(WS, started.id, {});
    await expect(service.stop(WS, started.id, {})).rejects.toMatchObject({
      code: "SESSION_ALREADY_COMPLETED",
    });

    const done = makeService(now, makeTask({ status: "DONE", remainingMinutes: 0 }));
    await expect(done.service.start(WS, TASK_ID)).rejects.toMatchObject({
      code: "TASK_ALREADY_COMPLETED",
    });
    await expect(done.service.manual(WS, TASK_ID, { minutes: 10 })).rejects.toMatchObject({
      code: "TASK_ALREADY_COMPLETED",
    });
  });

  it("sums repeated pause/resume cycles and honours a corrected remaining", async () => {
    const now = { value: minutes(0) };
    const { service } = makeService(now);
    const started = await service.start(WS, TASK_ID);

    now.value = minutes(10);
    await service.pause(WS, started.id);
    now.value = minutes(25);
    await service.resume(WS, started.id);
    now.value = minutes(40);
    const pausedAgain = await service.pause(WS, started.id);
    expect(pausedAgain.workedMinutes).toBe(25);
    now.value = minutes(90);
    await service.resume(WS, started.id);

    now.value = minutes(100);
    const { session, task } = await service.stop(WS, started.id, { remainingMinutes: 200 });
    expect(session.segments).toHaveLength(3);
    expect(session.workedMinutes).toBe(35);
    // Corrected by the user: not the 205 the proposal would have applied.
    expect(task.remainingMinutes).toBe(200);
  });

  it("resumes an orphaned session directly, counting only the capped segment", async () => {
    const now = { value: minutes(0) };
    const { service } = makeService(now);
    const started = await service.start(WS, TASK_ID);

    // Browser closed for 20 h; the first touch is the resume itself.
    now.value = minutes(60 * 20);
    const resumed = await service.resume(WS, started.id);
    expect(resumed.status).toBe("ACTIVE");
    expect(resumed.workedMinutes).toBe(720);
    expect(resumed.segments).toHaveLength(2);
    expect(resumed.segments[0]?.endedAt).toBe(minutes(720).toISOString());
    expect(resumed.segments[1]?.startedAt).toBe(minutes(60 * 20).toISOString());

    now.value = minutes(60 * 20 + 30);
    const { session } = await service.stop(WS, started.id, {});
    expect(session.workedMinutes).toBe(750);
  });

  it("stops an orphaned session directly without inflating worked time", async () => {
    const now = { value: minutes(0) };
    const { service } = makeService(now);
    const started = await service.start(WS, TASK_ID);

    now.value = minutes(60 * 30);
    const { session, task } = await service.stop(WS, started.id, {});
    expect(session.status).toBe("COMPLETED");
    expect(session.workedMinutes).toBe(720);
    expect(session.segments[0]?.endedAt).toBe(minutes(720).toISOString());
    expect(session.endedAt).toBe(minutes(60 * 30).toISOString());
    expect(task.remainingMinutes).toBe(0);
  });

  it("does not cap a segment at exactly the limit, only past it", async () => {
    const now = { value: minutes(0) };
    const { service } = makeService(now);
    await service.start(WS, TASK_ID);

    now.value = minutes(720);
    const atLimit = await service.active(WS);
    expect(atLimit?.status).toBe("ACTIVE");
    expect(atLimit?.workedMinutes).toBe(720);

    now.value = minutes(721);
    const pastLimit = await service.active(WS);
    expect(pastLimit?.status).toBe("PAUSED");
    expect(pastLimit?.workedMinutes).toBe(720);
  });

  it("hides other workspaces' tasks and sessions behind 404", async () => {
    const now = { value: minutes(0) };
    const { service } = makeService(now);
    const started = await service.start(WS, TASK_ID);
    await expect(service.pause("other-workspace", started.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(service.resume("other-workspace", started.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(service.stop("other-workspace", started.id, {})).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      service.manual("other-workspace", TASK_ID, { minutes: 10 }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.start("other-workspace", TASK_ID)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.listByTask("other-workspace", TASK_ID)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(await service.active("other-workspace")).toBeNull();
  });
});
