import { describe, expect, it } from "vitest";
import {
  formatDaysUntilDue,
  formatDecimal,
  formatDueDate,
  formatDurationMinutes,
  formatPressure,
  formatTodayDate,
  importanceLabel,
  pressureBarPercent,
  reasonLabel,
  tierLabel,
} from "./today-format.js";

describe("today labels", () => {
  it("translates every tier", () => {
    expect(tierLabel("OVERDUE")).toBe("Vencida");
    expect(tierLabel("CRITICAL")).toBe("Crítica");
    expect(tierLabel("AT_RISK")).toBe("En riesgo");
    expect(tierLabel("ON_TRACK")).toBe("En plazo");
  });

  it("translates every reason code", () => {
    expect(reasonLabel("OVERDUE")).toContain("pasado");
    expect(reasonLabel("NO_TIME_LEFT")).toContain("No queda tiempo");
    expect(reasonLabel("TIGHT_SCHEDULE")).toContain("justo");
    expect(reasonLabel("HIGH_IMPORTANCE")).toContain("importancia alta");
    expect(reasonLabel("COMFORTABLE")).toContain("margen");
  });

  it("translates importance", () => {
    expect(importanceLabel("LOW")).toBe("Baja");
    expect(importanceLabel("MEDIUM")).toBe("Media");
    expect(importanceLabel("HIGH")).toBe("Alta");
  });
});

describe("formatPressure", () => {
  it("renders pressure as a whole percentage", () => {
    expect(formatPressure({ pressure: 0, noCapacity: false })).toBe("0 %");
    expect(formatPressure({ pressure: 2 / 3, noCapacity: false })).toBe("67 %");
    expect(formatPressure({ pressure: 1.4, noCapacity: false })).toBe("140 %");
  });

  it("uses words when there is no capacity at all", () => {
    expect(formatPressure({ pressure: 10, noCapacity: true })).toBe("Sin tiempo disponible");
  });

  it("caps the bar width at 100", () => {
    expect(pressureBarPercent({ pressure: 0.5, noCapacity: false })).toBe(50);
    expect(pressureBarPercent({ pressure: 3, noCapacity: false })).toBe(100);
    expect(pressureBarPercent({ pressure: 10, noCapacity: true })).toBe(100);
  });
});

describe("formatDurationMinutes", () => {
  it("formats minutes, hours and mixed durations", () => {
    expect(formatDurationMinutes(0)).toBe("0 min");
    expect(formatDurationMinutes(45)).toBe("45 min");
    expect(formatDurationMinutes(60)).toBe("1 h");
    expect(formatDurationMinutes(150)).toBe("2 h 30 min");
  });
});

describe("formatDaysUntilDue", () => {
  it("uses words around today", () => {
    expect(formatDaysUntilDue(0)).toBe("hoy");
    expect(formatDaysUntilDue(1)).toBe("mañana");
    expect(formatDaysUntilDue(-1)).toBe("ayer");
    expect(formatDaysUntilDue(5)).toBe("en 5 días");
    expect(formatDaysUntilDue(-3)).toBe("hace 3 días");
  });
});

describe("decimal and date formatting", () => {
  it("uses the Spanish decimal comma", () => {
    expect(formatDecimal(1.5)).toBe("1,50");
    expect(formatDecimal(2)).toBe("2,00");
  });

  it("formats the header date in the workspace timezone", () => {
    // 2030-01-07 is a Monday; 08:00 UTC is 09:00 in Europe/Madrid.
    expect(formatTodayDate("2030-01-07T08:00:00.000Z", "Europe/Madrid")).toBe(
      "lunes, 7 de enero de 2030",
    );
  });

  it("formats a deadline with its local time", () => {
    expect(formatDueDate("2030-01-09T17:00:00.000Z", "Europe/Madrid")).toBe(
      "miércoles, 9 de enero, 18:00",
    );
  });
});
