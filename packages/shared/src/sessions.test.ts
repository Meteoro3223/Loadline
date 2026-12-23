import { describe, expect, it } from "vitest";
import { manualSessionSchema, sessionDtoSchema, stopSessionSchema } from "./sessions.js";

describe("session schemas", () => {
  it("stop body is optional-field only and rejects unknown keys", () => {
    expect(stopSessionSchema.parse({})).toEqual({});
    expect(stopSessionSchema.parse({ remainingMinutes: 30 })).toEqual({ remainingMinutes: 30 });
    expect(() => stopSessionSchema.parse({ workspaceId: "x" })).toThrow();
    expect(() => stopSessionSchema.parse({ remainingMinutes: -1 })).toThrow();
    expect(() => stopSessionSchema.parse({ remainingMinutes: 1.5 })).toThrow();
  });

  it("manual minutes are bounded to a day", () => {
    expect(manualSessionSchema.parse({ minutes: 45 })).toEqual({ minutes: 45 });
    expect(() => manualSessionSchema.parse({ minutes: 0 })).toThrow();
    expect(() => manualSessionSchema.parse({ minutes: 1441 })).toThrow();
  });

  it("DTO carries segments and worked minutes, never workspaceId", () => {
    const dto = {
      id: "00000000-0000-4000-8000-000000000001",
      taskId: "00000000-0000-4000-8000-000000000002",
      taskTitle: "Práctica",
      status: "PAUSED",
      startedAt: "2030-01-01T09:00:00.000Z",
      endedAt: null,
      workedMinutes: 25,
      segments: [{ startedAt: "2030-01-01T09:00:00.000Z", endedAt: "2030-01-01T09:25:00.000Z" }],
    };
    expect(sessionDtoSchema.parse(dto)).toEqual(dto);
    expect(() => sessionDtoSchema.parse({ ...dto, workspaceId: "x" })).toThrow();
  });
});
