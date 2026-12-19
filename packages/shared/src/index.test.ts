import { DEFAULT_ENGINE_CONFIG } from "@proyecto-c/core";
import { describe, expect, it } from "vitest";
import { createCourseSchema } from "./index.js";

describe("shared package", () => {
  it("resolves @proyecto-c/core from source without a build step", () => {
    expect(DEFAULT_ENGINE_CONFIG.maxPressure).toBe(10);
  });

  it("re-exports the course schemas from the package entry point", () => {
    expect(createCourseSchema.parse({ name: "Física" }).name).toBe("Física");
  });
});
