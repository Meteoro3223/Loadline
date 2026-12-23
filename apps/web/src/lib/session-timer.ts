// Pure timer logic for study sessions (P4-T4).
//
// Critical cut agreed with Bryan: the server session is the only truth
// (segments of worked time in the database). The three modes — free,
// block, pomodoro — are presentation only: they decide what the clock
// shows and when to announce, never what gets stored. Breaks are not
// worked time, so a pomodoro break pauses the server session.
//
// Everything here is deterministic: `nowMs` and the worked seconds derived
// from the server session are parameters, so the state machine is
// unit-testable without a DOM or fake timers.

export type TimerMode = "free" | "block" | "pomodoro";

export interface TimerPrefs {
  mode: TimerMode;
  blockMinutes: number;
  pomodoroWorkMinutes: number;
  pomodoroBreakMinutes: number;
}

export const DEFAULT_TIMER_PREFS: TimerPrefs = {
  mode: "free",
  blockMinutes: 50,
  pomodoroWorkMinutes: 25,
  pomodoroBreakMinutes: 5,
};

export const TIMER_PREFS_STORAGE_KEY = "loadline-timer-prefs";
export const TIMER_STATE_STORAGE_KEY = "loadline-timer-state";

const MIN_MINUTES = 1;
const MAX_MINUTES = 480;

function clampMinutes(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(value)));
}

/** Validates untrusted stored preferences, falling back per field. */
export function parseTimerPrefs(raw: unknown): TimerPrefs {
  if (typeof raw !== "object" || raw === null) {
    return { ...DEFAULT_TIMER_PREFS };
  }
  const record = raw as Record<string, unknown>;
  const mode =
    record["mode"] === "block" || record["mode"] === "pomodoro" ? record["mode"] : "free";
  return {
    mode,
    blockMinutes: clampMinutes(record["blockMinutes"], DEFAULT_TIMER_PREFS.blockMinutes),
    pomodoroWorkMinutes: clampMinutes(
      record["pomodoroWorkMinutes"],
      DEFAULT_TIMER_PREFS.pomodoroWorkMinutes,
    ),
    pomodoroBreakMinutes: clampMinutes(
      record["pomodoroBreakMinutes"],
      DEFAULT_TIMER_PREFS.pomodoroBreakMinutes,
    ),
  };
}

export function readTimerPrefs(storage: Pick<Storage, "getItem">): TimerPrefs {
  try {
    const raw = storage.getItem(TIMER_PREFS_STORAGE_KEY);
    return parseTimerPrefs(raw === null ? null : (JSON.parse(raw) as unknown));
  } catch {
    return { ...DEFAULT_TIMER_PREFS };
  }
}

export function storeTimerPrefs(storage: Pick<Storage, "setItem">, prefs: TimerPrefs): void {
  try {
    storage.setItem(TIMER_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Private mode or blocked storage: preferences just will not persist.
  }
}

// --- Server session shape (mirrors the API contract) -----------------------

export interface SessionSegment {
  startedAt: string;
  endedAt: string | null;
}

export interface StudySession {
  id: string;
  taskId: string;
  status: "ACTIVE" | "PAUSED" | "COMPLETED";
  startedAt: string;
  endedAt: string | null;
  workedMinutes: number;
  segments: SessionSegment[];
}

/**
 * Worked seconds derived from the server segments: closed segments in
 * full plus the open one up to `nowMs`. Falls back to the server's integer
 * `workedMinutes` when no segments are present. The local clock only
 * paints; this derivation is re-anchored on every server response.
 */
export function workedSeconds(session: StudySession, nowMs: number): number {
  if (session.segments.length === 0) {
    return session.workedMinutes * 60;
  }
  let total = 0;
  for (const segment of session.segments) {
    const start = Date.parse(segment.startedAt);
    const end = segment.endedAt === null ? nowMs : Date.parse(segment.endedAt);
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      total += (end - start) / 1000;
    }
  }
  return Math.floor(total);
}

/** Whole worked minutes, rounding partial minutes up once any time passed. */
export function workedWholeMinutes(seconds: number): number {
  return seconds <= 0 ? 0 : Math.ceil(seconds / 60);
}

/** Remaining-time proposal shown when stopping: never below zero. */
export function proposedRemainingMinutes(remainingMinutes: number, workedMinutes: number): number {
  return Math.max(0, remainingMinutes - workedMinutes);
}

// --- Timer state machine ----------------------------------------------------

export type TimerEvent = "block-finished" | "break-started" | "work-started";

export interface TimerState {
  sessionId: string;
  prefs: TimerPrefs;
  // Worked seconds already accumulated when this timer presentation began,
  // so a block counts only the time worked inside the block.
  startWorkedSeconds: number;
  // Block mode: the target was reached and announced; clock counts overtime.
  blockFinished: boolean;
  // Pomodoro mode.
  stage: "work" | "break";
  cycle: number;
  // Worked-seconds mark at which the current work stage ends.
  stageEndsAtWorkedSeconds: number;
  // Wall-clock instant at which the current break ends (breaks pause the
  // server session, so worked seconds do not advance during them).
  breakEndsAtMs: number | null;
}

export function createTimerState(
  sessionId: string,
  prefs: TimerPrefs,
  currentWorkedSeconds: number,
): TimerState {
  return {
    sessionId,
    prefs,
    startWorkedSeconds: currentWorkedSeconds,
    blockFinished: false,
    stage: "work",
    cycle: 1,
    stageEndsAtWorkedSeconds: currentWorkedSeconds + prefs.pomodoroWorkMinutes * 60,
    breakEndsAtMs: null,
  };
}

export interface TimerTick {
  state: TimerState;
  events: TimerEvent[];
}

/**
 * Advances the presentation state. The caller reacts to events:
 * "break-started" pauses the server session, "work-started" resumes it,
 * "block-finished" only announces (the user chooses to keep going or stop).
 * Events fire exactly once per transition.
 */
export function tickTimer(
  state: TimerState,
  currentWorkedSeconds: number,
  nowMs: number,
): TimerTick {
  const { prefs } = state;
  if (prefs.mode === "block") {
    const elapsed = currentWorkedSeconds - state.startWorkedSeconds;
    if (!state.blockFinished && elapsed >= prefs.blockMinutes * 60) {
      return { state: { ...state, blockFinished: true }, events: ["block-finished"] };
    }
    return { state, events: [] };
  }
  if (prefs.mode === "pomodoro") {
    if (state.stage === "work" && currentWorkedSeconds >= state.stageEndsAtWorkedSeconds) {
      return {
        state: {
          ...state,
          stage: "break",
          breakEndsAtMs: nowMs + prefs.pomodoroBreakMinutes * 60_000,
        },
        events: ["break-started"],
      };
    }
    if (state.stage === "break" && state.breakEndsAtMs !== null && nowMs >= state.breakEndsAtMs) {
      return {
        state: {
          ...state,
          stage: "work",
          cycle: state.cycle + 1,
          stageEndsAtWorkedSeconds: currentWorkedSeconds + prefs.pomodoroWorkMinutes * 60,
          breakEndsAtMs: null,
        },
        events: ["work-started"],
      };
    }
  }
  return { state, events: [] };
}

/** Skips the current pomodoro break, starting the next work stage now. */
export function skipBreak(state: TimerState, currentWorkedSeconds: number): TimerState {
  if (state.prefs.mode !== "pomodoro" || state.stage !== "break") {
    return state;
  }
  return {
    ...state,
    stage: "work",
    cycle: state.cycle + 1,
    stageEndsAtWorkedSeconds: currentWorkedSeconds + state.prefs.pomodoroWorkMinutes * 60,
    breakEndsAtMs: null,
  };
}

export interface ClockReading {
  /** Seconds shown on the clock (always >= 0). */
  seconds: number;
  /** True when counting down (block before target, pomodoro stages). */
  countdown: boolean;
  /** True once a block target passed and the clock counts overtime. */
  overtime: boolean;
}

export function clockReading(
  state: TimerState,
  currentWorkedSeconds: number,
  nowMs: number,
): ClockReading {
  const { prefs } = state;
  if (prefs.mode === "block") {
    const elapsed = Math.max(0, currentWorkedSeconds - state.startWorkedSeconds);
    const target = prefs.blockMinutes * 60;
    if (elapsed < target) {
      return { seconds: target - elapsed, countdown: true, overtime: false };
    }
    return { seconds: elapsed - target, countdown: false, overtime: true };
  }
  if (prefs.mode === "pomodoro") {
    if (state.stage === "break") {
      const remainingMs = (state.breakEndsAtMs ?? nowMs) - nowMs;
      return {
        seconds: Math.max(0, Math.ceil(remainingMs / 1000)),
        countdown: true,
        overtime: false,
      };
    }
    return {
      seconds: Math.max(0, state.stageEndsAtWorkedSeconds - currentWorkedSeconds),
      countdown: true,
      overtime: false,
    };
  }
  return { seconds: Math.max(0, currentWorkedSeconds), countdown: false, overtime: false };
}

/** "04:59", "59:59", "1:04:09". */
export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const mm = hours > 0 ? String(minutes).padStart(2, "0") : String(minutes).padStart(2, "0");
  const ss = String(rest).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

// --- Persisted presentation state (survives reloads) ------------------------

export function parseTimerState(raw: unknown): TimerState | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (typeof record["sessionId"] !== "string" || record["sessionId"] === "") {
    return null;
  }
  const number = (value: unknown, fallback: number): number =>
    typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return {
    sessionId: record["sessionId"],
    prefs: parseTimerPrefs(record["prefs"]),
    startWorkedSeconds: Math.max(0, number(record["startWorkedSeconds"], 0)),
    blockFinished: record["blockFinished"] === true,
    stage: record["stage"] === "break" ? "break" : "work",
    cycle: Math.max(1, Math.round(number(record["cycle"], 1))),
    stageEndsAtWorkedSeconds: Math.max(0, number(record["stageEndsAtWorkedSeconds"], 0)),
    breakEndsAtMs:
      typeof record["breakEndsAtMs"] === "number" && Number.isFinite(record["breakEndsAtMs"])
        ? record["breakEndsAtMs"]
        : null,
  };
}

export function readTimerState(storage: Pick<Storage, "getItem">): TimerState | null {
  try {
    const raw = storage.getItem(TIMER_STATE_STORAGE_KEY);
    return parseTimerState(raw === null ? null : (JSON.parse(raw) as unknown));
  } catch {
    return null;
  }
}

export function storeTimerState(
  storage: Pick<Storage, "setItem" | "removeItem">,
  state: TimerState | null,
): void {
  try {
    if (state === null) {
      storage.removeItem(TIMER_STATE_STORAGE_KEY);
    } else {
      storage.setItem(TIMER_STATE_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Blocked storage: the session still lives on the server; only the
    // mode presentation would reset to free after a reload.
  }
}
