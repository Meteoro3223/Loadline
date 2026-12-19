import { useId, useState } from "react";
import type { CourseDto, TodayItemDto, TodayTier } from "@loadline/shared";
import { useCompleteTask } from "../../api/hooks.js";
import { COPY } from "../../copy.js";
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

// Tier badge colours: overdue/critical demand attention, at-risk warns with
// the brand amber, on-track stays calm teal.
const TIER_BADGE_CLASSES: Record<TodayTier, string> = {
  OVERDUE: "bg-red-700 text-white",
  CRITICAL: "bg-red-100 text-red-900",
  AT_RISK: "bg-amber-100 text-amber-900",
  ON_TRACK: "bg-teal-50 text-[#0a5c5b]",
};

const TIER_BAR_CLASSES: Record<TodayTier, string> = {
  OVERDUE: "bg-red-700",
  CRITICAL: "bg-red-500",
  AT_RISK: "bg-[#f59e0b]",
  ON_TRACK: "bg-[#0e9594]",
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

  return (
    <li className="rounded-2xl bg-white p-4 shadow sm:p-5">
      <div className="flex items-start gap-3 sm:gap-4">
        <span
          aria-label={`Posición ${item.rank}`}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0a2a5e] text-base font-bold text-white"
        >
          {item.rank}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-base font-semibold break-words text-slate-900">{task.title}</h2>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TIER_BADGE_CLASSES[item.tier]}`}
            >
              {tierLabel(item.tier)}
            </span>
          </div>

          {course !== undefined ? (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: course.color }}
              />
              {course.name}
              {course.code !== null ? (
                <span className="text-slate-400">({course.code})</span>
              ) : null}
            </p>
          ) : null}

          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
            <div className="flex gap-1.5">
              <dt className="font-medium text-slate-500">{COPY.todayDueLabel}:</dt>
              <dd>
                {formatDueDate(task.dueAt, timezone)} ({formatDaysUntilDue(item.daysUntilDue)})
              </dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="font-medium text-slate-500">{COPY.todayRemainingLabel}:</dt>
              <dd>{formatDurationMinutes(task.remainingMinutes)}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="font-medium text-slate-500">{COPY.todayPressureLabel}:</dt>
              <dd className="font-semibold text-slate-800">{formatPressure(item)}</dd>
            </div>
          </dl>

          <div
            aria-hidden="true"
            className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200"
          >
            <div
              className={`h-full rounded-full ${TIER_BAR_CLASSES[item.tier]}`}
              style={{ width: `${pressureBarPercent(item)}%` }}
            />
          </div>

          {item.reasons.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {item.reasons.map((reason) => (
                <li
                  key={reason}
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700"
                >
                  {reasonLabel(reason)}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => complete.mutate(task.id)}
              disabled={complete.isPending}
              className="rounded-lg bg-[#0e9594] px-4 py-2 text-sm font-medium text-white hover:bg-[#0a7a79] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a2a5e] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {complete.isPending ? COPY.todayCompleting : COPY.todayComplete}
            </button>
            <button
              type="button"
              aria-expanded={whyOpen}
              aria-controls={whyId}
              onClick={() => setWhyOpen((open) => !open)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-[#0a2a5e] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e9594]"
            >
              {COPY.todayWhy}
            </button>
          </div>

          {complete.isError ? (
            <p role="alert" className="mt-2 text-sm font-medium text-red-900">
              {COPY.todayCompleteError}
            </p>
          ) : null}

          {whyOpen ? (
            <div id={whyId} className="mt-3 rounded-xl bg-slate-50 p-4">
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
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium whitespace-nowrap text-slate-800">{value}</dd>
    </div>
  );
}
