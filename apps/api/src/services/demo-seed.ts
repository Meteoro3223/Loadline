import { AVAILABILITY_WEEKDAYS, DEFAULT_AVAILABILITY_MINUTES } from "@loadline/shared";
import type { TaskImportance, TaskStatus, TaskType } from "@loadline/shared";

// Demo seed data (P3-T1). The builder is pure: given the same `now` and
// timezone it always returns the same seed, with deadlines expressed as wall
// times on civil dates relative to "today" in the workspace timezone. That
// keeps the public demo looking alive whenever a visitor arrives, instead of
// ageing into a list of long-overdue tasks.
//
// The set is tuned against the default availability (Mon-Fri 180 min,
// Sat-Sun 120 min) so that, on any weekday, it shows one overdue task, one
// critical, one at risk, several on track, and a collective-overload warning
// with a plausible deficit (a few hours, not days). `demo-seed.test.ts`
// verifies those tiers and the overload for every starting weekday.

export interface DemoSeedCourse {
  // Stable local key used to link seed tasks to seed courses before either
  // has a database id. Never persisted.
  key: string;
  name: string;
  code: string;
  color: string;
}

export interface DemoSeedTask {
  courseKey: string;
  title: string;
  description: string;
  type: TaskType;
  importance: TaskImportance;
  dueAt: Date;
  estimatedMinutes: number;
  remainingMinutes: number;
  status: TaskStatus;
}

export interface DemoSeedAvailabilityDay {
  weekday: number;
  minutes: number;
}

export interface DemoSeedData {
  courses: DemoSeedCourse[];
  tasks: DemoSeedTask[];
  availability: DemoSeedAvailabilityDay[];
}

interface DemoTaskSpec {
  courseKey: string;
  title: string;
  description: string;
  type: TaskType;
  importance: TaskImportance;
  // Civil days from today in the workspace timezone (negative = past).
  dueInDays: number;
  dueHour: number;
  dueMinute: number;
  estimatedMinutes: number;
  remainingMinutes: number;
  status: TaskStatus;
}

const DEMO_COURSES: readonly DemoSeedCourse[] = [
  { key: "calculo", name: "Cálculo", code: "MAT-101", color: "#0e9594" },
  { key: "programacion", name: "Programación", code: "INF-102", color: "#0a2a5e" },
  { key: "historia", name: "Historia", code: "HIS-103", color: "#f59e0b" },
];

const DEMO_TASKS: readonly DemoTaskSpec[] = [
  {
    courseKey: "historia",
    title: "Entregar el comentario de texto",
    description: "Comentario de la fuente primaria vista en clase, con introducción y conclusión.",
    type: "ASSIGNMENT",
    importance: "HIGH",
    dueInDays: -1,
    dueHour: 18,
    dueMinute: 0,
    estimatedMinutes: 180,
    remainingMinutes: 90,
    status: "IN_PROGRESS",
  },
  {
    courseKey: "programacion",
    title: "Terminar la práctica de estructuras de datos",
    description: "Implementar la lista enlazada y la tabla hash con sus tests.",
    type: "PROJECT",
    importance: "HIGH",
    dueInDays: 2,
    dueHour: 18,
    dueMinute: 0,
    estimatedMinutes: 600,
    remainingMinutes: 420,
    status: "IN_PROGRESS",
  },
  {
    courseKey: "calculo",
    title: "Preparar el examen de integrales",
    description: "Repasar integrales por partes, sustitución y ejercicios de exámenes anteriores.",
    type: "EXAM",
    importance: "HIGH",
    dueInDays: 4,
    dueHour: 18,
    dueMinute: 0,
    estimatedMinutes: 540,
    remainingMinutes: 360,
    status: "TODO",
  },
  {
    courseKey: "programacion",
    title: "Repasar los apuntes de redes",
    description: "Resumen del tema de protocolos y preguntas de repaso.",
    type: "STUDY",
    importance: "MEDIUM",
    dueInDays: 6,
    dueHour: 18,
    dueMinute: 0,
    estimatedMinutes: 240,
    remainingMinutes: 180,
    status: "TODO",
  },
  {
    courseKey: "calculo",
    title: "Hacer los ejercicios de límites",
    description: "Ejercicios 1 a 12 de la hoja de problemas.",
    type: "ASSIGNMENT",
    importance: "MEDIUM",
    dueInDays: 8,
    dueHour: 18,
    dueMinute: 0,
    estimatedMinutes: 180,
    remainingMinutes: 150,
    status: "TODO",
  },
  {
    courseKey: "historia",
    title: "Preparar la presentación del trabajo en grupo",
    description: "Diapositivas y guion de la parte que toca exponer.",
    type: "PROJECT",
    importance: "MEDIUM",
    dueInDays: 10,
    dueHour: 18,
    dueMinute: 0,
    estimatedMinutes: 300,
    remainingMinutes: 240,
    status: "TODO",
  },
  {
    courseKey: "programacion",
    title: "Leer el artículo sobre accesibilidad web",
    description: "Lectura recomendada para la sesión de laboratorio.",
    type: "OTHER",
    importance: "LOW",
    dueInDays: 14,
    dueHour: 18,
    dueMinute: 0,
    estimatedMinutes: 90,
    remainingMinutes: 90,
    status: "TODO",
  },
];

interface CivilDate {
  year: number;
  month: number;
  day: number;
}

function civilDateInTimezone(date: Date, timezone: string): CivilDate {
  const parts = new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: timezone,
  }).formatToParts(date);

  const get = (type: string): number => {
    const part = parts.find((candidate) => candidate.type === type);
    return part === undefined ? 0 : Number(part.value);
  };

  return { year: get("year"), month: get("month"), day: get("day") };
}

// Offset (zoned wall time minus UTC) in milliseconds at an instant.
function zoneOffsetMs(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone: timezone,
  }).formatToParts(date);

  const get = (type: string): number => {
    const part = parts.find((candidate) => candidate.type === type);
    return part === undefined ? 0 : Number(part.value);
  };

  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour") % 24,
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

// Wall time on a civil date in `timezone` -> UTC instant. Two offset passes
// so the offset is the one in force at the resulting instant (DST changes).
function zonedWallTimeToUtc(date: CivilDate, hour: number, minute: number, timezone: string): Date {
  const wallAsUtc = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  let utc = wallAsUtc - zoneOffsetMs(new Date(wallAsUtc), timezone);
  utc = wallAsUtc - zoneOffsetMs(new Date(utc), timezone);
  return new Date(utc);
}

function addCivilDays(date: CivilDate, days: number): CivilDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/**
 * Builds the demo seed relative to `now` in the workspace `timezone`.
 * Pure and deterministic. Throws a `RangeError` for an invalid `now` or
 * timezone, mirroring the engine in `packages/core`.
 */
export function buildDemoSeed(now: Date, timezone: string): DemoSeedData {
  if (Number.isNaN(now.getTime())) {
    throw new RangeError(`Invalid now date: ${String(now)}`);
  }
  let today: CivilDate;
  try {
    today = civilDateInTimezone(now, timezone);
  } catch (error) {
    throw new RangeError(`Invalid timezone: ${timezone}`, { cause: error });
  }

  return {
    courses: DEMO_COURSES.map((course) => ({ ...course })),
    tasks: DEMO_TASKS.map((task) => ({
      courseKey: task.courseKey,
      title: task.title,
      description: task.description,
      type: task.type,
      importance: task.importance,
      dueAt: zonedWallTimeToUtc(
        addCivilDays(today, task.dueInDays),
        task.dueHour,
        task.dueMinute,
        timezone,
      ),
      estimatedMinutes: task.estimatedMinutes,
      remainingMinutes: task.remainingMinutes,
      status: task.status,
    })),
    // Explicit rows for the default week, so the availability screen shows
    // real stored values instead of implicit fallbacks.
    availability: AVAILABILITY_WEEKDAYS.map((weekday) => ({
      weekday,
      minutes: DEFAULT_AVAILABILITY_MINUTES[weekday],
    })),
  };
}
