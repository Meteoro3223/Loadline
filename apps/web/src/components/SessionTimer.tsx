import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import {
  useActiveSession,
  useManualSession,
  usePauseSession,
  useResumeSession,
  useStartSession,
  useStopSession,
  useTask,
  useWorkspace,
} from "../api/hooks.js";
import { ApiClientError } from "../api/client.js";
import { COPY } from "../copy.js";
import { formatDuration } from "../lib/format.js";
import {
  clockReading,
  createTimerState,
  formatClock,
  proposedRemainingMinutes,
  readTimerPrefs,
  readTimerState,
  skipBreak,
  storeTimerPrefs,
  storeTimerState,
  tickTimer,
  workedSeconds,
  workedWholeMinutes,
} from "../lib/session-timer.js";
import type { TimerMode, TimerPrefs, TimerState } from "../lib/session-timer.js";
import { inputClass, primaryButtonClass, secondaryButtonClass } from "./ui.js";

// Study-session timer (P4-T4). The session lives in the database; this
// provider only paints it. Modes (free / block / pomodoro) are presentation
// over the same server segments — breaks pause the server session so they
// never count as worked time. See lib/session-timer.ts for the pure logic.

export interface SessionTaskRef {
  id: string;
  title: string;
  remainingMinutes: number;
}

interface SessionTimerContextValue {
  activeTaskId: string | null;
  requestStart: (task: SessionTaskRef) => void;
  requestManual: (task: SessionTaskRef) => void;
}

const SessionTimerContext = createContext<SessionTimerContextValue | null>(null);

function useSessionTimer(): SessionTimerContextValue {
  const value = useContext(SessionTimerContext);
  if (value === null) {
    throw new Error("useSessionTimer must be used inside SessionTimerProvider");
  }
  return value;
}

type DialogState =
  | { kind: "picker"; task: SessionTaskRef }
  | { kind: "conflict"; task: SessionTaskRef }
  | { kind: "stop"; after: SessionTaskRef | null }
  | { kind: "manual"; task: SessionTaskRef }
  | null;

function beep(): void {
  try {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtor === undefined) {
      return;
    }
    const context = new AudioCtor();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.08, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.6);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.6);
    oscillator.onended = () => void context.close();
  } catch {
    // Sound is a nicety; the visual announcement always happens.
  }
}

function notify(body: string): void {
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(COPY.sessionNotifyTitle, { body });
    }
  } catch {
    // Notifications are opt-in decoration; ignore failures.
  }
}

export function SessionTimerProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const workspace = useWorkspace();
  const activeQuery = useActiveSession(workspace.isSuccess);
  const active = activeQuery.data ?? null;
  const session = active?.session ?? null;
  const activeTask = useTask(session?.taskId ?? "");
  const startSession = useStartSession();
  const pauseSession = usePauseSession();
  const resumeSession = useResumeSession();
  const stopSession = useStopSession();
  const manualSession = useManualSession();

  const [prefs, setPrefs] = useState<TimerPrefs>(() => readTimerPrefs(window.localStorage));
  const [timerState, setTimerState] = useState<TimerState | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const barRef = useRef<HTMLDivElement>(null);
  const transitionInFlight = useRef(false);

  const announce = useCallback((message: string) => {
    setAnnouncement(message);
    beep();
    notify(message);
  }, []);

  // Re-anchor the presentation state whenever the server session changes:
  // restore the persisted mode after a reload, or fall back to free mode
  // for a session started elsewhere.
  useEffect(() => {
    if (activeQuery.isPending) {
      return;
    }
    if (session === null) {
      setTimerState(null);
      storeTimerState(window.localStorage, null);
      return;
    }
    setTimerState((current) => {
      if (current !== null && current.sessionId === session.id) {
        return current;
      }
      const stored = readTimerState(window.localStorage);
      if (stored !== null && stored.sessionId === session.id) {
        return stored;
      }
      return createTimerState(
        session.id,
        { ...prefs, mode: "free" },
        workedSeconds(session, Date.now()),
      );
    });
    // prefs intentionally excluded: only the session identity re-anchors.
  }, [activeQuery.isPending, session?.id]);

  useEffect(() => {
    if (timerState !== null) {
      storeTimerState(window.localStorage, timerState);
    }
  }, [timerState]);

  // Paint clock. The interval only re-renders; worked time always derives
  // from the server segments.
  useEffect(() => {
    if (session === null) {
      return;
    }
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [session]);

  const currentWorkedSeconds = session === null ? 0 : workedSeconds(session, nowMs);

  // Mode transitions (block finished, pomodoro stage changes).
  useEffect(() => {
    if (session === null || timerState === null || transitionInFlight.current) {
      return;
    }
    const { state, events } = tickTimer(timerState, currentWorkedSeconds, nowMs);
    if (events.length === 0) {
      return;
    }
    setTimerState(state);
    for (const event of events) {
      if (event === "block-finished") {
        announce(COPY.sessionBlockFinished(activeTask.data?.title ?? active?.taskTitle ?? ""));
      } else if (event === "break-started") {
        announce(COPY.sessionBreakStarted);
        transitionInFlight.current = true;
        pauseSession.mutate(session.id, {
          onError: () => setActionError(COPY.sessionActionError),
          onSettled: () => {
            transitionInFlight.current = false;
          },
        });
      } else {
        announce(COPY.sessionWorkStarted);
        transitionInFlight.current = true;
        resumeSession.mutate(session.id, {
          onError: () => setActionError(COPY.sessionActionError),
          onSettled: () => {
            transitionInFlight.current = false;
          },
        });
      }
    }
  }, [nowMs]);

  const focusBar = useCallback(() => {
    barRef.current?.focus();
    barRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  const requestStart = useCallback(
    (task: SessionTaskRef) => {
      setActionError(null);
      if (session !== null && session.taskId === task.id) {
        focusBar();
        return;
      }
      if (session !== null) {
        setDialog({ kind: "conflict", task });
        return;
      }
      setDialog({ kind: "picker", task });
    },
    [session, focusBar],
  );

  const requestManual = useCallback((task: SessionTaskRef) => {
    setActionError(null);
    setDialog({ kind: "manual", task });
  }, []);

  async function handleStart(task: SessionTaskRef, chosen: TimerPrefs): Promise<void> {
    setPrefs(chosen);
    storeTimerPrefs(window.localStorage, chosen);
    try {
      const created = await startSession.mutateAsync(task.id);
      setTimerState(createTimerState(created.id, chosen, workedSeconds(created, Date.now())));
      setAnnouncement(null);
      setDialog(null);
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "SESSION_ALREADY_ACTIVE") {
        await activeQuery.refetch();
        setDialog({ kind: "conflict", task });
        return;
      }
      setActionError(COPY.sessionStartError);
    }
  }

  async function handlePauseResume(): Promise<void> {
    if (session === null || timerState === null) {
      return;
    }
    setActionError(null);
    try {
      if (timerState.prefs.mode === "pomodoro" && timerState.stage === "break") {
        setTimerState(skipBreak(timerState, currentWorkedSeconds));
        await resumeSession.mutateAsync(session.id);
      } else if (session.status === "PAUSED") {
        await resumeSession.mutateAsync(session.id);
      } else {
        await pauseSession.mutateAsync(session.id);
      }
    } catch {
      setActionError(COPY.sessionActionError);
    }
  }

  const contextValue: SessionTimerContextValue = {
    activeTaskId: session?.taskId ?? null,
    requestStart,
    requestManual,
  };

  const reading =
    session !== null && timerState !== null
      ? clockReading(timerState, currentWorkedSeconds, nowMs)
      : null;
  const inBreak = timerState?.prefs.mode === "pomodoro" && timerState.stage === "break";
  const taskTitle = activeTask.data?.title ?? active?.taskTitle ?? "";

  return (
    <SessionTimerContext.Provider value={contextValue}>
      {children}

      {session !== null && timerState !== null && reading !== null && (
        <>
          {/* Spacer so the fixed bar never covers page content. */}
          <div aria-hidden="true" className="h-28" />
          <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-3 sm:px-6 sm:pb-4">
            <div
              ref={barRef}
              tabIndex={-1}
              role="region"
              aria-label={COPY.sessionBarLabel}
              className={`mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border bg-surface px-4 py-3 shadow-lg focus-visible:outline-2 focus-visible:outline-accent ${
                reading.overtime || inBreak ? "border-amber" : "border-line"
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{taskTitle}</p>
                <p className="text-xs text-muted">
                  {timerState.prefs.mode === "pomodoro"
                    ? `${inBreak ? COPY.sessionBreak : COPY.sessionWork} · ${COPY.sessionCycle(timerState.cycle)}`
                    : timerState.prefs.mode === "block"
                      ? reading.overtime
                        ? COPY.sessionOvertime
                        : COPY.sessionModeBlock
                      : COPY.sessionModeFree}
                  {session.status === "PAUSED" && !inBreak ? ` · ${COPY.sessionPaused}` : ""}
                </p>
              </div>
              <p
                aria-hidden="true"
                className="text-2xl font-extrabold tracking-tight text-ink tabular-nums"
              >
                {reading.countdown ? "−" : ""}
                {formatClock(reading.seconds)}
              </p>
              <div className="flex flex-wrap gap-2">
                {inBreak ? (
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    disabled={resumeSession.isPending}
                    onClick={() => void handlePauseResume()}
                  >
                    {COPY.sessionSkipBreak}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    disabled={pauseSession.isPending || resumeSession.isPending}
                    onClick={() => void handlePauseResume()}
                  >
                    {session.status === "PAUSED" ? COPY.sessionResume : COPY.sessionPause}
                  </button>
                )}
                <button
                  type="button"
                  className={primaryButtonClass}
                  onClick={() => setDialog({ kind: "stop", after: null })}
                >
                  {COPY.sessionStop}
                </button>
              </div>
              <p
                aria-live="polite"
                className={
                  announcement !== null ? "w-full text-sm font-medium text-accent-dark" : "sr-only"
                }
              >
                {announcement ?? ""}
              </p>
              {actionError !== null && dialog === null && (
                <p role="alert" className="w-full text-sm font-medium text-danger">
                  {actionError}
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {dialog?.kind === "picker" && (
        <ModePickerDialog
          task={dialog.task}
          initialPrefs={prefs}
          isStarting={startSession.isPending}
          error={actionError}
          onCancel={() => setDialog(null)}
          onStart={(chosen) => void handleStart(dialog.task, chosen)}
        />
      )}

      {dialog?.kind === "conflict" && session !== null && (
        <DialogShell title={COPY.sessionConflictTitle} onCancel={() => setDialog(null)}>
          <p className="text-sm leading-relaxed text-muted">
            {COPY.sessionConflictBody(taskTitle)}
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button type="button" className={secondaryButtonClass} onClick={() => setDialog(null)}>
              {COPY.dialogCancel}
            </button>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => {
                setDialog(null);
                focusBar();
              }}
            >
              {COPY.sessionConflictGo}
            </button>
            <button
              type="button"
              className={primaryButtonClass}
              onClick={() => setDialog({ kind: "stop", after: dialog.task })}
            >
              {COPY.sessionConflictStopAndStart}
            </button>
          </div>
        </DialogShell>
      )}

      {dialog?.kind === "stop" && session !== null && (
        <StopDialog
          title={taskTitle}
          workedMinutes={workedWholeMinutes(currentWorkedSeconds)}
          remainingMinutes={activeTask.data?.remainingMinutes ?? 0}
          isSaving={stopSession.isPending}
          error={actionError}
          onCancel={() => setDialog(null)}
          onConfirm={(remainingMinutes) => {
            const after = dialog.after;
            void (async () => {
              setActionError(null);
              try {
                await stopSession.mutateAsync({
                  sessionId: session.id,
                  input: remainingMinutes === undefined ? {} : { remainingMinutes },
                });
                setTimerState(null);
                storeTimerState(window.localStorage, null);
                setAnnouncement(null);
                setDialog(after === null ? null : { kind: "picker", task: after });
              } catch {
                setActionError(COPY.sessionStopError);
              }
            })();
          }}
        />
      )}

      {dialog?.kind === "manual" && (
        <ManualDialog
          task={dialog.task}
          isSaving={manualSession.isPending}
          error={actionError}
          onCancel={() => setDialog(null)}
          onConfirm={(minutes, remainingMinutes) => {
            void (async () => {
              setActionError(null);
              try {
                await manualSession.mutateAsync({
                  taskId: dialog.task.id,
                  input:
                    remainingMinutes === undefined ? { minutes } : { minutes, remainingMinutes },
                });
                setDialog(null);
              } catch {
                setActionError(COPY.sessionManualError);
              }
            })();
          }}
        />
      )}
    </SessionTimerContext.Provider>
  );
}

/** «Empezar» / «Añadir tiempo» actions for a task card (Hoy and Tareas). */
export function SessionTaskActions({
  task,
  startPrimary = false,
}: {
  task: SessionTaskRef;
  startPrimary?: boolean;
}): React.JSX.Element {
  const { activeTaskId, requestStart, requestManual } = useSessionTimer();
  const isActive = activeTaskId === task.id;
  return (
    <>
      <button
        type="button"
        className={startPrimary ? primaryButtonClass : secondaryButtonClass}
        onClick={() => requestStart(task)}
      >
        {isActive ? COPY.sessionRunning : COPY.sessionStart}
      </button>
      <button type="button" className={secondaryButtonClass} onClick={() => requestManual(task)}>
        {COPY.sessionAddTime}
      </button>
    </>
  );
}

function DialogShell({
  title,
  onCancel,
  children,
}: {
  title: string;
  onCancel: () => void;
  children: React.ReactNode;
}): React.JSX.Element {
  const titleId = useId();
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const first = cardRef.current?.querySelector<HTMLElement>(
      "button:not([disabled]), input:not([disabled])",
    );
    first?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== "Tab" || cardRef.current === null) {
        return;
      }
      const focusable = cardRef.current.querySelectorAll<HTMLElement>(
        "button:not([disabled]), input:not([disabled])",
      );
      if (focusable.length === 0) {
        return;
      }
      const firstEl = focusable[0];
      const lastEl = focusable[focusable.length - 1];
      if (firstEl === undefined || lastEl === undefined) {
        return;
      }
      if (event.shiftKey && document.activeElement === firstEl) {
        event.preventDefault();
        lastEl.focus();
      } else if (!event.shiftKey && document.activeElement === lastEl) {
        event.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused instanceof HTMLElement) {
        previouslyFocused.focus();
      }
    };
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl"
      >
        <h2 id={titleId} className="text-lg font-bold tracking-tight text-ink">
          {title}
        </h2>
        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}

function parseMinutesInput(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) {
    return null;
  }
  const minutes = Number(value);
  return minutes >= 1 && minutes <= 480 ? minutes : null;
}

function ModePickerDialog({
  task,
  initialPrefs,
  isStarting,
  error,
  onCancel,
  onStart,
}: {
  task: SessionTaskRef;
  initialPrefs: TimerPrefs;
  isStarting: boolean;
  error: string | null;
  onCancel: () => void;
  onStart: (prefs: TimerPrefs) => void;
}): React.JSX.Element {
  const [mode, setMode] = useState<TimerMode>(initialPrefs.mode);
  const [blockMinutes, setBlockMinutes] = useState(String(initialPrefs.blockMinutes));
  const [workMinutes, setWorkMinutes] = useState(String(initialPrefs.pomodoroWorkMinutes));
  const [breakMinutes, setBreakMinutes] = useState(String(initialPrefs.pomodoroBreakMinutes));
  const [showError, setShowError] = useState(false);
  const [notifyPermission, setNotifyPermission] = useState<string>(
    "Notification" in window ? Notification.permission : "denied",
  );

  const modes: { value: TimerMode; label: string; hint: string }[] = [
    { value: "free", label: COPY.sessionModeFree, hint: COPY.sessionModeFreeHint },
    { value: "block", label: COPY.sessionModeBlock, hint: COPY.sessionModeBlockHint },
    { value: "pomodoro", label: COPY.sessionModePomodoro, hint: COPY.sessionModePomodoroHint },
  ];

  function submit(): void {
    const block = parseMinutesInput(blockMinutes);
    const work = parseMinutesInput(workMinutes);
    const rest = parseMinutesInput(breakMinutes);
    if (block === null || work === null || rest === null) {
      setShowError(true);
      return;
    }
    onStart({
      mode,
      blockMinutes: block,
      pomodoroWorkMinutes: work,
      pomodoroBreakMinutes: rest,
    });
  }

  return (
    <DialogShell title={COPY.sessionModeTitle(task.title)} onCancel={onCancel}>
      <div role="radiogroup" aria-label={COPY.sessionModeTitle(task.title)} className="grid gap-2">
        {modes.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={mode === option.value}
            disabled={isStarting}
            onClick={() => {
              // Free mode starts in one tap; the others reveal their inputs.
              if (option.value === "free") {
                onStart({ ...initialPrefs, mode: "free" });
              } else {
                setMode(option.value);
              }
            }}
            className={`rounded-xl border px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 ${
              mode === option.value
                ? "border-accent bg-soft"
                : "border-line bg-surface hover:border-chip-line"
            }`}
          >
            <span className="block text-sm font-semibold text-ink">{option.label}</span>
            <span className="block text-xs text-muted">{option.hint}</span>
          </button>
        ))}
      </div>

      {mode === "block" && (
        <label className="mt-4 block text-sm font-medium text-ink">
          {COPY.sessionBlockMinutesLabel}
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={480}
            value={blockMinutes}
            onChange={(event) => setBlockMinutes(event.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
      )}
      {mode === "pomodoro" && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium text-ink">
            {COPY.sessionPomodoroWorkLabel}
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={480}
              value={workMinutes}
              onChange={(event) => setWorkMinutes(event.target.value)}
              className={`${inputClass} mt-1`}
            />
          </label>
          <label className="block text-sm font-medium text-ink">
            {COPY.sessionPomodoroBreakLabel}
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={480}
              value={breakMinutes}
              onChange={(event) => setBreakMinutes(event.target.value)}
              className={`${inputClass} mt-1`}
            />
          </label>
        </div>
      )}

      {showError && (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {COPY.sessionMinutesError}
        </p>
      )}
      {error !== null && (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        {notifyPermission === "default" ? (
          <button
            type="button"
            className="rounded-full px-2 py-1.5 text-xs font-medium text-muted underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
            onClick={() => {
              void Notification.requestPermission().then(setNotifyPermission);
            }}
          >
            {COPY.sessionNotifyEnable}
          </button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button type="button" className={secondaryButtonClass} onClick={onCancel}>
            {COPY.dialogCancel}
          </button>
          {mode !== "free" && (
            <button
              type="button"
              className={primaryButtonClass}
              disabled={isStarting}
              onClick={submit}
            >
              {isStarting ? COPY.sessionStarting : COPY.sessionStart}
            </button>
          )}
        </div>
      </div>
    </DialogShell>
  );
}

function RemainingProposalField({
  proposal,
  value,
  onChange,
}: {
  proposal: number;
  value: string;
  onChange: (value: string) => void;
}): React.JSX.Element {
  const id = useId();
  return (
    <div className="mt-4">
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {COPY.sessionRemainingProposalLabel}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={100000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClass} mt-1`}
      />
      <p className="mt-1 text-xs text-muted">
        {COPY.sessionRemainingProposalHint} ({formatDuration(proposal)})
      </p>
    </div>
  );
}

function StopDialog({
  title,
  workedMinutes,
  remainingMinutes,
  isSaving,
  error,
  onCancel,
  onConfirm,
}: {
  title: string;
  workedMinutes: number;
  remainingMinutes: number;
  isSaving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (remainingMinutes: number | undefined) => void;
}): React.JSX.Element {
  const proposal = proposedRemainingMinutes(remainingMinutes, workedMinutes);
  const [value, setValue] = useState(String(proposal));
  const edited = value !== String(proposal);
  const parsed = /^\d+$/.test(value.trim()) ? Number(value) : null;

  return (
    <DialogShell title={COPY.sessionStopTitle(title)} onCancel={onCancel}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (parsed !== null) {
            // Untouched proposal: let the server apply its own, computed
            // from the exact worked time at stop.
            onConfirm(edited ? parsed : undefined);
          }
        }}
      >
        <p className="text-sm text-muted">
          {COPY.sessionWorkedSummary(formatDuration(workedMinutes))}
        </p>
        <RemainingProposalField proposal={proposal} value={value} onChange={setValue} />
        {error !== null && (
          <p role="alert" className="mt-3 text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className={secondaryButtonClass} onClick={onCancel}>
            {COPY.dialogCancel}
          </button>
          <button
            type="submit"
            className={primaryButtonClass}
            disabled={isSaving || parsed === null}
          >
            {isSaving ? COPY.sessionStopSaving : COPY.sessionStopConfirm}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}

function ManualDialog({
  task,
  isSaving,
  error,
  onCancel,
  onConfirm,
}: {
  task: SessionTaskRef;
  isSaving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (minutes: number, remainingMinutes: number | undefined) => void;
}): React.JSX.Element {
  const [minutesValue, setMinutesValue] = useState("25");
  const minutes = parseMinutesInput(minutesValue);
  const proposal = proposedRemainingMinutes(task.remainingMinutes, minutes ?? 0);
  const [remainingValue, setRemainingValue] = useState<string | null>(null);
  const shownRemaining = remainingValue ?? String(proposal);
  const edited = remainingValue !== null && remainingValue !== String(proposal);
  const parsedRemaining = /^\d+$/.test(shownRemaining.trim()) ? Number(shownRemaining) : null;
  const minutesId = useId();

  return (
    <DialogShell title={COPY.sessionManualTitle(task.title)} onCancel={onCancel}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (minutes !== null && parsedRemaining !== null) {
            onConfirm(minutes, edited ? parsedRemaining : undefined);
          }
        }}
      >
        <label htmlFor={minutesId} className="block text-sm font-medium text-ink">
          {COPY.sessionManualMinutesLabel}
        </label>
        <input
          id={minutesId}
          type="number"
          inputMode="numeric"
          min={1}
          max={480}
          value={minutesValue}
          onChange={(event) => setMinutesValue(event.target.value)}
          className={`${inputClass} mt-1`}
        />
        {minutes === null && (
          <p role="alert" className="mt-2 text-sm font-medium text-danger">
            {COPY.sessionMinutesError}
          </p>
        )}
        <RemainingProposalField
          proposal={proposal}
          value={shownRemaining}
          onChange={setRemainingValue}
        />
        {error !== null && (
          <p role="alert" className="mt-3 text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className={secondaryButtonClass} onClick={onCancel}>
            {COPY.dialogCancel}
          </button>
          <button
            type="submit"
            className={primaryButtonClass}
            disabled={isSaving || minutes === null || parsedRemaining === null}
          >
            {isSaving ? COPY.sessionStopSaving : COPY.sessionManualConfirm}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
