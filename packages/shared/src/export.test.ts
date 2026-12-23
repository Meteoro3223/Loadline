import { describe, expect, it } from "vitest";
import { WORKSPACE_EXPORT_VERSION, workspaceExportSchema } from "./export.js";

const COURSE = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Tecnologías Audiovisuales",
  code: "TAV",
  color: "#0e9594",
  archivedAt: "2030-01-01T00:00:00.000Z",
  estimatedMinutes: 500,
  workedMinutes: 480,
};

const TASK = {
  id: "00000000-0000-4000-8000-000000000002",
  courseId: COURSE.id,
  title: "Entregar práctica",
  description: null,
  type: "ASSIGNMENT",
  importance: "HIGH",
  dueAt: "2030-01-09T17:00:00.000Z",
  estimatedMinutes: 500,
  remainingMinutes: 0,
  workedMinutes: 480,
  status: "DONE",
  completedAt: "2030-01-08T10:00:00.000Z",
  createdAt: "2030-01-07T08:00:00.000Z",
};

const EXPORT = {
  version: WORKSPACE_EXPORT_VERSION,
  exportedAt: "2030-01-07T08:00:00.000Z",
  timezone: "Europe/Madrid",
  courses: [COURSE],
  tasks: [TASK],
  availability: {
    days: [
      { weekday: 1, minutes: 180 },
      { weekday: 2, minutes: 180 },
      { weekday: 3, minutes: 180 },
      { weekday: 4, minutes: 180 },
      { weekday: 5, minutes: 180 },
      { weekday: 6, minutes: 120 },
      { weekday: 7, minutes: 120 },
    ],
  },
};

describe("workspaceExportSchema", () => {
  it("accepts a complete export with archived courses and completed tasks", () => {
    expect(workspaceExportSchema.parse(EXPORT)).toEqual(EXPORT);
  });

  it("accepts an empty workspace", () => {
    const empty = { ...EXPORT, courses: [], tasks: [] };
    expect(workspaceExportSchema.safeParse(empty).success).toBe(true);
  });

  it("rejects an unknown version", () => {
    expect(workspaceExportSchema.safeParse({ ...EXPORT, version: 2 }).success).toBe(false);
  });

  it("rejects workspaceId and tokenHash at any level", () => {
    expect(workspaceExportSchema.safeParse({ ...EXPORT, workspaceId: COURSE.id }).success).toBe(
      false,
    );
    expect(workspaceExportSchema.safeParse({ ...EXPORT, tokenHash: "secret" }).success).toBe(false);
    expect(
      workspaceExportSchema.safeParse({
        ...EXPORT,
        tasks: [{ ...TASK, workspaceId: COURSE.id }],
      }).success,
    ).toBe(false);
    expect(
      workspaceExportSchema.safeParse({
        ...EXPORT,
        courses: [{ ...COURSE, tokenHash: "secret" }],
      }).success,
    ).toBe(false);
  });

  it("rejects availability that does not cover the whole week", () => {
    const partial = {
      ...EXPORT,
      availability: { days: EXPORT.availability.days.slice(0, 6) },
    };
    expect(workspaceExportSchema.safeParse(partial).success).toBe(false);
  });
});
