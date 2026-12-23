import { describe, expect, it } from "vitest";
import { workedVsEstimatedLabel } from "./estimated-vs-real.js";

describe("workedVsEstimatedLabel", () => {
  it("is null when nothing has been worked yet", () => {
    expect(workedVsEstimatedLabel(0, 240)).toBeNull();
    expect(workedVsEstimatedLabel(0, 0)).toBeNull();
  });

  it("shows worked against estimated once there is logged time", () => {
    expect(workedVsEstimatedLabel(50, 240)).toBe("Trabajado 50 min de 4 h estimados");
    expect(workedVsEstimatedLabel(90, 120)).toBe("Trabajado 1 h 30 min de 2 h estimados");
  });

  it("still shows when worked time exceeds the estimate", () => {
    expect(workedVsEstimatedLabel(300, 240)).toBe("Trabajado 5 h de 4 h estimados");
  });

  it("shows against a zero estimate", () => {
    expect(workedVsEstimatedLabel(25, 0)).toBe("Trabajado 25 min de 0 min estimados");
  });
});
