import { describe, expect, it } from "vitest";
import { demoResetResponseSchema } from "./demo.js";

describe("demoResetResponseSchema", () => {
  it("accepts the reset counts", () => {
    expect(demoResetResponseSchema.parse({ demo: { courses: 3, tasks: 7 } })).toEqual({
      demo: { courses: 3, tasks: 7 },
    });
  });

  it("rejects unknown keys and negative counts", () => {
    expect(
      demoResetResponseSchema.safeParse({ demo: { courses: 3, tasks: 7 }, workspaceId: "x" })
        .success,
    ).toBe(false);
    expect(demoResetResponseSchema.safeParse({ demo: { courses: -1, tasks: 7 } }).success).toBe(
      false,
    );
    expect(demoResetResponseSchema.safeParse({ demo: { courses: 3 } }).success).toBe(false);
  });
});
