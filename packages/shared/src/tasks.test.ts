import { describe, expect, it } from "vitest";
import {
  createTaskSchema,
  listTasksQuerySchema,
  taskDtoSchema,
  updateTaskSchema,
} from "./tasks.js";

const DUE_AT = "2030-01-10T18:00:00.000Z";
const COURSE_ID = "00000000-0000-4000-8000-000000000001";

describe("createTaskSchema", () => {
  it("trims the title and applies type/importance defaults", () => {
    const parsed = createTaskSchema.parse({
      title: "  Entregar práctica  ",
      dueAt: DUE_AT,
      estimatedMinutes: 240,
    });

    expect(parsed).toEqual({
      title: "Entregar práctica",
      type: "OTHER",
      importance: "MEDIUM",
      dueAt: DUE_AT,
      estimatedMinutes: 240,
    });
  });

  it("accepts a full payload including course and remaining minutes", () => {
    const parsed = createTaskSchema.parse({
      title: "Examen parcial",
      description: "Temas 1 a 4",
      courseId: COURSE_ID,
      type: "EXAM",
      importance: "HIGH",
      dueAt: DUE_AT,
      estimatedMinutes: 360,
      remainingMinutes: 300,
    });

    expect(parsed.courseId).toBe(COURSE_ID);
    expect(parsed.remainingMinutes).toBe(300);
  });

  it.each([
    ["a missing title", { dueAt: DUE_AT, estimatedMinutes: 60 }],
    ["an empty title", { title: "   ", dueAt: DUE_AT, estimatedMinutes: 60 }],
    ["a title over the limit", { title: "x".repeat(201), dueAt: DUE_AT, estimatedMinutes: 60 }],
    [
      "a description over the limit",
      { title: "T", description: "x".repeat(2001), dueAt: DUE_AT, estimatedMinutes: 60 },
    ],
    ["a malformed dueAt", { title: "T", dueAt: "next Friday", estimatedMinutes: 60 }],
    ["negative estimated minutes", { title: "T", dueAt: DUE_AT, estimatedMinutes: -1 }],
    ["fractional estimated minutes", { title: "T", dueAt: DUE_AT, estimatedMinutes: 1.5 }],
    ["estimated minutes over the cap", { title: "T", dueAt: DUE_AT, estimatedMinutes: 100_001 }],
    [
      "remaining minutes over the cap",
      { title: "T", dueAt: DUE_AT, estimatedMinutes: 60, remainingMinutes: 100_001 },
    ],
    ["an unknown type", { title: "T", type: "CHORE", dueAt: DUE_AT, estimatedMinutes: 60 }],
    [
      "an unknown importance",
      { title: "T", importance: "URGENT", dueAt: DUE_AT, estimatedMinutes: 60 },
    ],
    ["a non-uuid courseId", { title: "T", courseId: "abc", dueAt: DUE_AT, estimatedMinutes: 60 }],
    [
      "a client-supplied status",
      { title: "T", status: "DONE", dueAt: DUE_AT, estimatedMinutes: 60 },
    ],
    [
      "a client-supplied workspaceId",
      { title: "T", workspaceId: COURSE_ID, dueAt: DUE_AT, estimatedMinutes: 60 },
    ],
    [
      "a client-supplied completedAt",
      { title: "T", completedAt: DUE_AT, dueAt: DUE_AT, estimatedMinutes: 60 },
    ],
  ])("rejects %s", (_label, input) => {
    expect(createTaskSchema.safeParse(input).success).toBe(false);
  });
});

describe("updateTaskSchema", () => {
  it("accepts a status-only patch", () => {
    expect(updateTaskSchema.parse({ status: "DONE" })).toEqual({ status: "DONE" });
  });

  it("accepts clearing course and description with null", () => {
    expect(updateTaskSchema.parse({ courseId: null, description: null })).toEqual({
      courseId: null,
      description: null,
    });
  });

  it.each([
    ["an empty patch", {}],
    ["an unknown status", { status: "ARCHIVED" }],
    ["negative remaining minutes", { remainingMinutes: -30 }],
    ["a client-supplied completedAt", { completedAt: DUE_AT }],
    ["an unknown field", { surprise: true }],
  ])("rejects %s", (_label, input) => {
    expect(updateTaskSchema.safeParse(input).success).toBe(false);
  });
});

describe("listTasksQuerySchema", () => {
  it("defaults to sorting by due date", () => {
    expect(listTasksQuerySchema.parse({})).toEqual({ sort: "dueAt" });
  });

  it("accepts status, course and createdAt sorting", () => {
    expect(
      listTasksQuerySchema.parse({ status: "TODO", courseId: COURSE_ID, sort: "createdAt" }),
    ).toEqual({ status: "TODO", courseId: COURSE_ID, sort: "createdAt" });
  });

  it.each([
    ["an unknown status", { status: "ARCHIVED" }],
    ["an unknown sort", { sort: "title" }],
    ["a non-uuid courseId", { courseId: "abc" }],
    ["an unknown key", { workspaceId: COURSE_ID }],
  ])("rejects %s", (_label, input) => {
    expect(listTasksQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe("taskDtoSchema workedMinutes (P4-T5)", () => {
  const dto = {
    id: COURSE_ID,
    courseId: null,
    title: "Práctica",
    description: null,
    type: "PROJECT",
    importance: "HIGH",
    dueAt: DUE_AT,
    estimatedMinutes: 240,
    remainingMinutes: 190,
    status: "TODO",
    completedAt: null,
    createdAt: DUE_AT,
  };

  it("defaults workedMinutes to 0 for payloads from before P4-T5", () => {
    expect(taskDtoSchema.parse(dto).workedMinutes).toBe(0);
  });

  it("accepts logged worked minutes and rejects negative ones", () => {
    expect(taskDtoSchema.parse({ ...dto, workedMinutes: 50 }).workedMinutes).toBe(50);
    expect(taskDtoSchema.safeParse({ ...dto, workedMinutes: -1 }).success).toBe(false);
  });
});
