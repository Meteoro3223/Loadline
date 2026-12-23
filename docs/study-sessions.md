# Study sessions API (P4-T1..T3)

A study session is a clean record of work segments on one task. How the
client presents the timer — free-running, a target block the user picks, or
Pomodoro work/break cycles — is client presentation only and is **not**
modelled in the database (PLAN D17). Breaks are never stored as work:
pausing closes the current segment, resuming opens a new one.

All routes live under `/api/v1`, require the workspace session cookie, and
never expose `workspaceId`. Errors use the common envelope
`{ "error": { "code", "message", "details"? } }`.

## Session DTO

```json
{
  "id": "uuid",
  "taskId": "uuid",
  "taskTitle": "Práctica",
  "status": "ACTIVE | PAUSED | COMPLETED",
  "startedAt": "ISO datetime (UTC)",
  "endedAt": "ISO datetime | null",
  "workedMinutes": 50,
  "segments": [{ "startedAt": "ISO datetime", "endedAt": "ISO datetime | null" }]
}
```

`workedMinutes` is the sum of closed segments plus, while `ACTIVE`, the open
segment up to the moment the API answered, in whole minutes (partial minutes
are summed before flooring). Shared Zod schemas live in
`packages/shared/src/sessions.ts`.

## Routes

| Route                                 | Body                                    | Response                                                       |
| ------------------------------------- | --------------------------------------- | -------------------------------------------------------------- |
| `POST /tasks/:taskId/sessions/start`  | —                                       | `201 { session }`                                              |
| `POST /tasks/:taskId/sessions/manual` | `{ minutes, remainingMinutes? }`        | `201 { session, task }`                                        |
| `GET /tasks/:taskId/sessions`         | —                                       | `200 { sessions }` (newest first)                              |
| `GET /sessions/active`                | —                                       | `200 { session \| null }` (the open session, ACTIVE or PAUSED) |
| `POST /sessions/:sessionId/pause`     | —                                       | `200 { session }`                                              |
| `POST /sessions/:sessionId/resume`    | —                                       | `200 { session }`                                              |
| `POST /sessions/:sessionId/stop`      | `{ remainingMinutes? }` (body optional) | `200 { session, task }`                                        |

## Rules

- **One open session per workspace.** Starting while a session is ACTIVE or
  PAUSED (on any task) returns `409` with code `SESSION_ALREADY_ACTIVE` and
  the open session DTO in `error.details.session`. The open session is never
  closed silently. Enforced by a per-workspace advisory lock in a
  transaction, with a partial unique index
  (`study_session_one_open_per_workspace`) as the database backstop.
- **Pause/resume.** Pause closes the current segment; resume opens a new
  one. Pausing a non-ACTIVE session → `409 SESSION_NOT_ACTIVE`; resuming a
  non-PAUSED one → `409 SESSION_NOT_PAUSED`; stopping a completed one →
  `409 SESSION_ALREADY_COMPLETED`.
- **Orphan policy (P4-T2).** An open segment older than
  `SESSION_MAX_SEGMENT_MINUTES` (default 720 = 12 h) is closed at the cap on
  the next read or operation and the session is left PAUSED. The time is
  neither lost nor inflated; the user can resume or stop it afterwards.
- **Remaining proposal (P4-T3).** On stop/manual, the task's
  `remainingMinutes` becomes the confirmed/corrected value when sent, else
  the proposal `max(0, remaining − workedMinutes)`. Accepting is sending no
  body — minimal friction. Reaching zero does **not** complete the task;
  completing stays the explicit tasks-API action.
- **Manual entries** are completed sessions with one segment ending now
  (`minutes` between 1 and 1440). They do not conflict with an open session.
- **Completed tasks** reject start/manual with `409 TASK_ALREADY_COMPLETED`;
  reopen the task first.
- **Isolation.** A task or session from another workspace is
  indistinguishable from a missing one (`404 NOT_FOUND`).
