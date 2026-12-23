import { describe, expect, it } from "vitest";
import {
  courseDtoSchema,
  createCourseSchema,
  DEFAULT_COURSE_COLOR,
  listCoursesQuerySchema,
  updateCourseSchema,
} from "./courses.js";

describe("createCourseSchema", () => {
  it("trims the name and defaults the colour", () => {
    const parsed = createCourseSchema.parse({ name: "  Matemáticas  " });

    expect(parsed).toEqual({ name: "Matemáticas", color: DEFAULT_COURSE_COLOR });
  });

  it("rejects unknown keys such as workspaceId", () => {
    const result = createCourseSchema.safeParse({
      name: "Matemáticas",
      workspaceId: "00000000-0000-4000-8000-000000000000",
    });

    expect(result.success).toBe(false);
  });

  it.each([
    ["an empty name", { name: "   " }],
    ["a name over the limit", { name: "x".repeat(121) }],
    ["a non-hex colour", { name: "Matemáticas", color: "red" }],
    ["a short hex colour", { name: "Matemáticas", color: "#fff" }],
    ["an empty code", { name: "Matemáticas", code: " " }],
  ])("rejects %s", (_label, input) => {
    expect(createCourseSchema.safeParse(input).success).toBe(false);
  });
});

describe("updateCourseSchema", () => {
  it("accepts archiving on its own", () => {
    expect(updateCourseSchema.parse({ archived: true })).toEqual({ archived: true });
  });

  it("accepts clearing the code with null", () => {
    expect(updateCourseSchema.parse({ code: null })).toEqual({ code: null });
  });

  it("rejects an empty patch", () => {
    expect(updateCourseSchema.safeParse({}).success).toBe(false);
  });

  it("rejects archivedAt from the client", () => {
    const result = updateCourseSchema.safeParse({ archivedAt: "2030-01-01T00:00:00.000Z" });

    expect(result.success).toBe(false);
  });
});

describe("listCoursesQuerySchema", () => {
  it("defaults to active courses only", () => {
    expect(listCoursesQuerySchema.parse({})).toEqual({ archived: "false" });
  });

  it("rejects unknown query values", () => {
    expect(listCoursesQuerySchema.safeParse({ archived: "yes" }).success).toBe(false);
  });
});

describe("courseDtoSchema time totals (P4-T5)", () => {
  const dto = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Cálculo",
    code: "MAT-101",
    color: "#0e9594",
    archivedAt: null,
  };

  it("defaults estimated/worked totals to 0 for older payloads", () => {
    const parsed = courseDtoSchema.parse(dto);
    expect(parsed.estimatedMinutes).toBe(0);
    expect(parsed.workedMinutes).toBe(0);
  });

  it("accepts totals and rejects negative ones", () => {
    const parsed = courseDtoSchema.parse({ ...dto, estimatedMinutes: 360, workedMinutes: 80 });
    expect(parsed.estimatedMinutes).toBe(360);
    expect(parsed.workedMinutes).toBe(80);
    expect(courseDtoSchema.safeParse({ ...dto, workedMinutes: -5 }).success).toBe(false);
  });
});
