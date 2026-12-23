import { describe, expect, it } from "vitest";
import type { TaskDto } from "@loadline/shared";
import { buildTaskPayload, emptyTaskFormState, taskToFormState } from "./task-form.js";

const TZ = "Europe/Madrid";

describe("buildTaskPayload", () => {
  it("builds a valid create payload without status or remaining minutes", () => {
    const state = {
      ...emptyTaskFormState(),
      title: "Entregar práctica",
      dueAtLocal: "2030-01-07T09:00",
      estimateHours: "1",
      estimateMinutes: "30",
    };
    const result = buildTaskPayload(state, TZ, "create");
    expect(result.errors).toEqual({});
    expect(result.payload).toMatchObject({
      title: "Entregar práctica",
      description: null,
      courseId: null,
      dueAt: "2030-01-07T08:00:00.000Z",
      estimatedMinutes: 90,
    });
    expect(result.payload).not.toHaveProperty("status");
    expect(result.payload).not.toHaveProperty("remainingMinutes");
  });

  it("includes remaining minutes and status on edit", () => {
    const state = {
      ...emptyTaskFormState(),
      title: "Estudiar",
      dueAtLocal: "2030-01-07T09:00",
      remainingHours: "0",
      remainingMinutes: "45",
      status: "IN_PROGRESS" as const,
    };
    const result = buildTaskPayload(state, TZ, "edit");
    expect(result.payload).toMatchObject({ remainingMinutes: 45, status: "IN_PROGRESS" });
  });

  it("reports Spanish field errors for an empty title and missing date", () => {
    const result = buildTaskPayload(emptyTaskFormState(), TZ, "create");
    expect(result.payload).toBeNull();
    expect(result.errors.dueAtLocal).toBeDefined();
  });

  it("rejects negative or fractional durations", () => {
    const state = {
      ...emptyTaskFormState(),
      title: "X",
      dueAtLocal: "2030-01-07T09:00",
      estimateHours: "-1",
    };
    const result = buildTaskPayload(state, TZ, "create");
    expect(result.payload).toBeNull();
    expect(result.errors.estimateHours).toBeDefined();
  });
});

describe("taskToFormState", () => {
  it("splits minutes into hours and minutes and localises the due date", () => {
    const task: TaskDto = {
      id: "00000000-0000-4000-8000-000000000001",
      courseId: null,
      title: "Examen",
      description: null,
      type: "EXAM",
      importance: "HIGH",
      dueAt: "2030-07-07T07:30:00.000Z",
      estimatedMinutes: 150,
      remainingMinutes: 45,
      workedMinutes: 105,
      status: "TODO",
      completedAt: null,
      createdAt: "2030-01-01T00:00:00.000Z",
    };
    const state = taskToFormState(task, TZ);
    expect(state.dueAtLocal).toBe("2030-07-07T09:30");
    expect(state.estimateHours).toBe("2");
    expect(state.estimateMinutes).toBe("30");
    expect(state.remainingHours).toBe("0");
    expect(state.remainingMinutes).toBe("45");
  });
});
