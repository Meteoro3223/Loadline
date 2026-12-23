import { useId, useState } from "react";
import type { CourseDto, TodayItemDto, TodayTier } from "@loadline/shared";
import { useCompleteTask } from "../../api/hooks.js";
import { COPY } from "../../copy.js";
import { SessionTaskActions } from "../SessionTimer.js";
import { secondaryButtonClass } from "../ui.js";
import { workedVsEstimatedLabel } from "../../lib/estimated-vs-real.js";
import {
  formatDaysUntilDue,
  formatDecimal,
  formatDueDate,
  formatDurationMinutes,
  formatPressure,
  importanceLabel,
  pressureBarPercent,
  reasonLabel,
  tierLabel,
} from "../../lib/today-format.js";

// Tier badge colours (C3 minimal): soft tinted pills, urgency carried by
// the badge while the pressure bar stays a single accent colour.
const TIER_BADGE_CLASSES: Record<TodayTier, string> = {
  OVERDUE: "bg-danger-bg text-danger",
  CRITICAL: "bg-warn-bg text-warn",
  AT_RISK: "bg-alert-bg text-warn",
  ON_TRACK: "bg-soft text-accent-dark",
};

interface TodayItemCardProps {
  item: TodayItemDto;
  course: CourseDto | undefined;
  timezone: string;
}

// One ranked task: position, title, course, tier, deadline, remaining time
// and pressure up front; the full breakdown behind "¿Por qué este orden?".
export function TodayItemCard({ item, course, timezone }: TodayItemCardProps): React.JSX.Element {
  const [whyOpen, setWhyOpen] = useState(false);
  const whyId = useId();
  const complete = useCompleteTask();
  const { task } = item;
  const workedLabel = workedVsEstimatedLabel(task.workedMinutes, task.estimatedMinutes);

  return (
    <li className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-start gap-3 sm:gap-4">
        <span
          aria-label={`Posición ${item.rank}`}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-soft text-sm font-bold text-accent-dark"
        >
          {item.rank}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-base font-semibold break-words text-ink">{task.title}</h2>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TIER_BADGE_CLASSES[item.tier]}`}
            >
              {tierLabel(item.tier)}
            </span>
          </div>

          {course !== undefined ? (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: course.color }}
              />
              {course.name}
              {course.code !== null ? <span className="text-muted">({course.code})</span> : null}
            </p>
          ) : null}

          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
            <div className="flex gap-1.5">
              <dt className="font-medium text-muted">{COPY.todayDueLabel}:</dt>
              <dd>
                {formatDueDate(task.dueAt, timezone)} ({formatDaysUntilDue(item.daysUntilDue)})
              </dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="font-medium text-muted">{COPY.todayRemainingLabel}:</dt>
              <dd>{formatDurationMinutes(task.remainingMinutes)}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="font-medium text-muted">{COPY.todayPressureLabel}:</dt>
              <dd className="font-semibold text-ink">{formatPressure(item)}</dd>
            </div>
          </dl>

          {workedLabel !== null ? <p className="mt-1 text-sm text-muted">{workedLabel}</p> : null}

          <div
            aria-hidden="true"
            className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-line"
          >
            <div
              className="h-full rounded-full bg-accent"
              style={{ width: `${pressureBarPercent(item)}%` }}
            />
          </div>

          {item.reasons.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {item.reasons.map((reason) => (
                <li
                  key={reason}
                  className="rounded-full border border-chip-line bg-surface px-2.5 py-1 text-xs text-muted"
                >
                  {reasonLabel(reason)}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <SessionTaskActions task={task} startPrimary />
            <button
              type="button"
              onClick={() => complete.mutate(task.id)}
              disabled={complete.isPending}
              className={secondaryButtonClass}
            >
              {complete.isPending ? COPY.todayCompleting : COPY.todayComplete}
            </button>
            <button
              type="button"
              aria-expanded={whyOpen}
              aria-controls={whyId}
              onClick={() => setWhyOpen((open) => !open)}
              className="rounded-full px-3 py-2 text-sm font-semibold text-accent-dark underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {COPY.todayWhy}
            </button>
          </div>

          {complete.isError ? (
            <p role="alert" className="mt-2 text-sm font-medium text-danger">
              {COPY.todayCompleteError}
            </p>
          ) : null}

          {whyOpen ? (
            <div id={whyId} className="mt-3 rounded-xl border border-line bg-surface-soft p-4">
              <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <WhyRow
                  label={COPY.todayWhyRemaining}
                  value={`${task.remainingMinutes} (${formatDurationMinutes(task.remainingMinutes)})`}
                />
                <WhyRow
                  label={COPY.todayWhyAvailable}
                  value={`${item.availableMinutes} (${formatDurationMinutes(item.availableMinutes)})`}
                />
                <WhyRow
                  label={COPY.todayWhyDays}
                  value={`${item.daysUntilDue} (${formatDaysUntilDue(item.daysUntilDue)})`}
                />
                <WhyRow
                  label={COPY.todayWhyImportanceWeight}
                  value={`${formatDecimal(item.importanceWeight)} · ${importanceLabel(task.importance)}`}
                />
                <WhyRow label={COPY.todayWhyPressure} value={formatPressure(item)} />
                <WhyRow label={COPY.todayWhyScore} value={formatDecimal(item.score)} />
              </dl>
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function WhyRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium whitespace-nowrap text-ink">{value}</dd>
    </div>
  );
}
