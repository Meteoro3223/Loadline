// Study-session policy (P4-T2). An open work segment longer than this cap is
// treated as orphaned (the user started the timer and walked away): on the
// next read or operation it is closed at the cap and the session is left
// PAUSED, so the time is neither lost nor inflated. 12 hours covers any
// honest study block while bounding the damage of a forgotten timer.
export const DEFAULT_SESSION_MAX_SEGMENT_MINUTES = 12 * 60;
