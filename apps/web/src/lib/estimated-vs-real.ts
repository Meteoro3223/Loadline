import { COPY } from "../copy.js";
import { formatDuration } from "./format.js";

// Estimated vs. real (P4-T5), shown only where there is logged time: a task
// or course with nothing worked yet gets no line at all instead of a row of
// zeroes. No dashboard, no charts (phase 6) and no automatic adjustment
// (phase 7) — just the two figures side by side.
export function workedVsEstimatedLabel(
  workedMinutes: number,
  estimatedMinutes: number,
): string | null {
  if (workedMinutes <= 0) {
    return null;
  }
  return COPY.workedVsEstimated(formatDuration(workedMinutes), formatDuration(estimatedMinutes));
}
