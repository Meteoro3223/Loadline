import type { TodayOverloadDto } from "@loadline/shared";
import { Link } from "react-router";
import { COPY } from "../../copy.js";
import { formatDueDate, formatDurationMinutes } from "../../lib/today-format.js";

interface OverloadWarningProps {
  readonly overload: TodayOverloadDto;
  readonly timezone: string;
}

// Collective overload warning (P2-T10): shown only when cumulative demand
// exceeds capacity at some deadline, even if every task fits on its own.
export function OverloadWarning({
  overload,
  timezone,
}: OverloadWarningProps): React.JSX.Element | null {
  if (overload.feasible || overload.deadline === null) {
    return null;
  }

  return (
    <section role="alert" className="mt-6 rounded-md border-l-5 border-amber bg-alert-bg p-5">
      <h2 className="text-base font-bold text-ink">{COPY.overloadTitle}</h2>
      <p className="mt-1 max-w-prose text-sm text-ink">
        {COPY.overloadBody(
          formatDurationMinutes(overload.deficitMinutes),
          formatDueDate(overload.deadline, timezone),
          formatDurationMinutes(overload.demandMinutes),
          formatDurationMinutes(overload.capacityMinutes),
        )}
      </p>
      <p className="mt-2 max-w-prose text-sm text-muted">{COPY.overloadSuggestion}</p>
      <Link
        to="/disponibilidad"
        className="mt-3 inline-block rounded-full bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-accent-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {COPY.overloadAvailabilityAction}
      </Link>
    </section>
  );
}
