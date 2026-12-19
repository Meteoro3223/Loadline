import type { TodayItemDto, TodayReasonCode, TodayTier } from "@loadline/shared";
import { COPY } from "../copy.js";

// Pure presentation helpers for the Today view (P2-T9): Spanish labels and
// number/date formatting for the ranking the server computed. No fetching,
// no recomputing of pressure or order.

export function tierLabel(tier: TodayTier): string {
  switch (tier) {
    case "OVERDUE":
      return COPY.tierOverdue;
    case "CRITICAL":
      return COPY.tierCritical;
    case "AT_RISK":
      return COPY.tierAtRisk;
    case "ON_TRACK":
      return COPY.tierOnTrack;
  }
}

export function reasonLabel(reason: TodayReasonCode): string {
  switch (reason) {
    case "OVERDUE":
      return COPY.reasonOverdue;
    case "NO_TIME_LEFT":
      return COPY.reasonNoTimeLeft;
    case "TIGHT_SCHEDULE":
      return COPY.reasonTightSchedule;
    case "HIGH_IMPORTANCE":
      return COPY.reasonHighImportance;
    case "COMFORTABLE":
      return COPY.reasonComfortable;
  }
}

export function importanceLabel(importance: TodayItemDto["task"]["importance"]): string {
  switch (importance) {
    case "LOW":
      return COPY.importanceLow;
    case "MEDIUM":
      return COPY.importanceMedium;
    case "HIGH":
      return COPY.importanceHigh;
  }
}

const decimalFormat = new Intl.NumberFormat("es-ES", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// Engine ratios (pressure, score, weight) with Spanish decimal comma.
export function formatDecimal(value: number): string {
  return decimalFormat.format(value);
}

// Pressure as a whole percentage of the available time. The engine caps
// pressure, so the percentage is always finite; noCapacity is the special
// "no time at all" case and gets words instead of a misleading number.
export function formatPressure(item: Pick<TodayItemDto, "pressure" | "noCapacity">): string {
  if (item.noCapacity) {
    return COPY.todayNoCapacity;
  }
  return `${Math.round(item.pressure * 100)} %`;
}

// Width of the pressure bar, capped so critical tasks do not overflow.
export function pressureBarPercent(item: Pick<TodayItemDto, "pressure" | "noCapacity">): number {
  if (item.noCapacity) {
    return 100;
  }
  return Math.min(100, Math.round(item.pressure * 100));
}

// Human duration from integer minutes: "45 min", "2 h", "2 h 30 min".
export function formatDurationMinutes(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

// Civil days until due as words: hoy / mañana / ayer / en X días / hace X días.
export function formatDaysUntilDue(daysUntilDue: number): string {
  if (daysUntilDue === 0) {
    return COPY.daysToday;
  }
  if (daysUntilDue === 1) {
    return COPY.daysTomorrow;
  }
  if (daysUntilDue === -1) {
    return COPY.daysYesterday;
  }
  return daysUntilDue > 1 ? `en ${daysUntilDue} días` : `hace ${-daysUntilDue} días`;
}

// "lunes, 7 de enero de 2030" for the page header, in the workspace timezone.
export function formatTodayDate(generatedAt: string, timezone: string): string {
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: timezone,
  }).format(new Date(generatedAt));
}

// "miércoles 9 de enero, 18:00" for a task deadline, workspace timezone.
export function formatDueDate(dueAt: string, timezone: string): string {
  const date = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: timezone,
  }).format(new Date(dueAt));
  const time = new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(dueAt));
  return `${date}, ${time}`;
}
