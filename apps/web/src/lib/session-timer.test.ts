import { describe, expect, it } from "vitest";
import {
  clockReading,
  createTimerState,
  DEFAULT_TIMER_PREFS,
  formatClock,
  parseTimerPrefs,
  parseTimerState,
  proposedRemainingMinutes,
  skipBreak,
  tickTimer,
  workedSeconds,
  workedWholeMinutes,
} from "./session-timer.js";
import type { StudySession, TimerPrefs } from "./session-timer.js";

const BLOCK: TimerPrefs = { ...DEFAULT_TIMER_PREFS, mode: "block", blockMinutes: 50 };
const POMODORO: TimerPrefs = {
  ...DEFAULT_TIMER_PREFS,
  mode: "pomodoro",
  pomodoroWorkMinutes: 25,
  pomodoroBreakMinutes: 5,
};

function session(overrides: Partial<StudySession> = {}): StudySession {
  return {
    id: "session-1",
    taskId: "task-1",
    status: "ACTIVE",
    startedAt: "2026-12-23T17:00:00.000Z",
    endedAt: null,
    workedMinutes: 0,
    segments: [],
    ...overrides,
  };
}

describe("workedSeconds", () => {
  it("sums closed segments and the open one up to now", () => {
    const value = session({
      segments: [
        { startedAt: "2026-12-23T17:00:00.000Z", endedAt: "2026-12-23T17:25:00.000Z" },
        { startedAt: "2026-12-23T17:30:00.000Z", endedAt: null },
      ],
    });
    const now = Date.parse("2026-12-23T17:40:30.000Z");
    expect(workedSeconds(value, now)).toBe(25 * 60 + 10 * 60 + 30);
  });

  it("does not advance while paused (no open segment)", () => {
    const value = session({
      status: "PAUSED",
      segments: [{ startedAt: "2026-12-23T17:00:00.000Z", endedAt: "2026-12-23T17:10:00.000Z" }],
    });
    expect(workedSeconds(value, Date.parse("2026-12-23T18:00:00.000Z"))).toBe(600);
  });

  it("falls back to workedMinutes without segments", () => {
    expect(workedSeconds(session({ workedMinutes: 42 }), 0)).toBe(42 * 60);
  });
});

describe("proposal", () => {
  it("subtracts worked minutes and floors at zero", () => {
    expect(proposedRemainingMinutes(420, 80)).toBe(340);
    expect(proposedRemainingMinutes(30, 45)).toBe(0);
    expect(proposedRemainingMinutes(0, 0)).toBe(0);
  });

  it("rounds partial worked minutes up, zero stays zero", () => {
    expect(workedWholeMinutes(0)).toBe(0);
    expect(workedWholeMinutes(1)).toBe(1);
    expect(workedWholeMinutes(61)).toBe(2);
  });
});

describe("block mode", () => {
  it("counts down from the target, then overtime, announcing once", () => {
    let state = createTimerState("s1", BLOCK, 0);
    expect(clockReading(state, 0, 0)).toEqual({
      seconds: 50 * 60,
      countdown: true,
      overtime: false,
    });
    expect(clockReading(state, 20 * 60, 0).seconds).toBe(30 * 60);

    let tick = tickTimer(state, 49 * 60, 0);
    expect(tick.events).toEqual([]);
    state = tick.state;

    tick = tickTimer(state, 50 * 60, 0);
    expect(tick.events).toEqual(["block-finished"]);
    state = tick.state;
    expect(clockReading(state, 55 * 60, 0)).toEqual({
      seconds: 300,
      countdown: false,
      overtime: true,
    });

    // No repeated announcement while overtime keeps counting.
    expect(tickTimer(state, 56 * 60, 0).events).toEqual([]);
  });

  it("only counts time worked inside the block", () => {
    const state = createTimerState("s1", BLOCK, 600);
    expect(clockReading(state, 600, 0).seconds).toBe(50 * 60);
    expect(tickTimer(state, 600 + 50 * 60 - 1, 0).events).toEqual([]);
    expect(tickTimer(state, 600 + 50 * 60, 0).events).toEqual(["block-finished"]);
  });
});

describe("pomodoro mode", () => {
  it("alternates work and break, breaks measured on the wall clock", () => {
    const t0 = 1_000_000;
    let state = createTimerState("s1", POMODORO, 0);
    expect(clockReading(state, 0, t0).seconds).toBe(25 * 60);
    expect(clockReading(state, 24 * 60, t0).seconds).toBe(60);

    let tick = tickTimer(state, 25 * 60, t0);
    expect(tick.events).toEqual(["break-started"]);
    state = tick.state;
    expect(state.stage).toBe("break");
    // During the break the server session is paused: worked seconds freeze
    // and the break counts down by wall clock.
    expect(clockReading(state, 25 * 60, t0 + 60_000).seconds).toBe(4 * 60);
    expect(tickTimer(state, 25 * 60, t0 + 4 * 60_000).events).toEqual([]);

    tick = tickTimer(state, 25 * 60, t0 + 5 * 60_000);
    expect(tick.events).toEqual(["work-started"]);
    state = tick.state;
    expect(state.cycle).toBe(2);
    expect(clockReading(state, 25 * 60, t0 + 5 * 60_000).seconds).toBe(25 * 60);
  });

  it("manual pause during work delays the break (worked seconds freeze)", () => {
    const state = createTimerState("s1", POMODORO, 0);
    // An hour of wall time passes but only 10 worked minutes accumulate.
    expect(tickTimer(state, 10 * 60, 3_600_000).events).toEqual([]);
  });

  it("skipping a break starts the next cycle immediately", () => {
    const t0 = 0;
    const working = createTimerState("s1", POMODORO, 0);
    const breaking = tickTimer(working, 25 * 60, t0).state;
    const skipped = skipBreak(breaking, 25 * 60);
    expect(skipped.stage).toBe("work");
    expect(skipped.cycle).toBe(2);
    expect(skipBreak(skipped, 25 * 60)).toBe(skipped);
  });
});

describe("free mode and clock format", () => {
  it("counts worked time up", () => {
    const state = createTimerState("s1", DEFAULT_TIMER_PREFS, 0);
    expect(clockReading(state, 754, 0)).toEqual({
      seconds: 754,
      countdown: false,
      overtime: false,
    });
    expect(tickTimer(state, 999_999, 0).events).toEqual([]);
  });

  it("formats mm:ss and h:mm:ss", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(299)).toBe("04:59");
    expect(formatClock(3599)).toBe("59:59");
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(3849)).toBe("1:04:09");
  });
});

describe("preferences and persisted state", () => {
  it("falls back per field and clamps durations", () => {
    expect(parseTimerPrefs(null)).toEqual(DEFAULT_TIMER_PREFS);
    expect(parseTimerPrefs({ mode: "pomodoro", pomodoroWorkMinutes: 0 })).toEqual({
      ...DEFAULT_TIMER_PREFS,
      mode: "pomodoro",
      pomodoroWorkMinutes: 1,
    });
    expect(parseTimerPrefs({ mode: "nope", blockMinutes: 9999 }).blockMinutes).toBe(480);
    expect(parseTimerPrefs({ blockMinutes: "50" }).blockMinutes).toBe(50);
  });

  it("round-trips a persisted state and rejects garbage", () => {
    const state = createTimerState("s1", POMODORO, 120);
    expect(parseTimerState(JSON.parse(JSON.stringify(state)) as unknown)).toEqual(state);
    expect(parseTimerState(null)).toBeNull();
    expect(parseTimerState({ sessionId: "" })).toBeNull();
    expect(parseTimerState("free")).toBeNull();
  });
});
