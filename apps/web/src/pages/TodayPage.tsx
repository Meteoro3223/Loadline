import { Link } from "react-router";
import { useCourses, useHealth, useToday } from "../api/hooks.js";
import { OverloadWarning } from "../components/today/OverloadWarning.js";
import { TodayItemCard } from "../components/today/TodayItemCard.js";
import { COPY } from "../copy.js";
import { formatTodayDate } from "../lib/today-format.js";

// Today view (P2-T9): the server-ranked list of open tasks with the
// explainable breakdown per item. Courses are fetched including archived
// ones so a task grouped under an archived course still shows its label.
export function TodayPage(): React.JSX.Element {
  const today = useToday();
  const courses = useCourses("all");
  const health = useHealth();

  const courseById = new Map((courses.data ?? []).map((course) => [course.id, course]));

  return (
    <section>
      <header>
        <h1 className="text-[34px] leading-tight font-extrabold tracking-tight text-ink">
          {COPY.todayTitle}
        </h1>
        <p className="mt-1 text-sm text-muted">{COPY.todaySubtitle}</p>
        {today.data !== undefined ? (
          <p className="mt-2 text-sm text-muted">
            <span className="font-medium text-ink first-letter:uppercase">
              {formatTodayDate(today.data.generatedAt, today.data.timezone)}
            </span>{" "}
            · {COPY.todayTimezoneLabel}: {today.data.timezone}
          </p>
        ) : null}
      </header>

      {today.data !== undefined ? (
        <OverloadWarning overload={today.data.overload} timezone={today.data.timezone} />
      ) : null}

      {today.isPending ? (
        <p aria-live="polite" aria-busy="true" className="mt-6 text-sm text-muted">
          {COPY.todayLoading}
        </p>
      ) : today.isError ? (
        <div className="mt-6 rounded-xl border border-line bg-surface p-6">
          <p role="alert" className="text-sm font-medium text-danger">
            {COPY.todayError}
          </p>
          <button
            type="button"
            onClick={() => void today.refetch()}
            className="mt-4 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-accent-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {COPY.todayRetry}
          </button>
        </div>
      ) : today.data.items.length === 0 ? (
        <div className="mt-6 rounded-xl border border-line bg-surface p-6 text-center">
          <h2 className="text-lg font-bold tracking-tight text-ink">{COPY.todayEmptyTitle}</h2>
          <p className="mx-auto mt-2 max-w-prose text-sm text-muted">{COPY.todayEmptyBody}</p>
          <Link
            to="/tareas"
            className="mt-4 inline-block rounded-full bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-accent-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {COPY.todayEmptyAction}
          </Link>
        </div>
      ) : (
        <ol className="mt-6 flex flex-col gap-4">
          {today.data.items.map((item) => (
            <TodayItemCard
              key={item.task.id}
              item={item}
              course={item.task.courseId === null ? undefined : courseById.get(item.task.courseId)}
              timezone={today.data.timezone}
            />
          ))}
        </ol>
      )}

      <aside className="mt-6 rounded-xl border border-line bg-surface p-5">
        <h2 className="text-base font-bold tracking-tight text-ink">{COPY.todayFormulaTitle}</h2>
        <p className="mt-1 max-w-prose text-sm text-muted">{COPY.todayFormulaBody}</p>
      </aside>

      <p aria-live="polite" className="mt-4 text-xs text-muted">
        {health.data?.status === "ok"
          ? COPY.todayServiceOk
          : health.data?.status === "degraded"
            ? COPY.todayServiceDegraded
            : health.isError
              ? COPY.todayServiceError
              : null}
      </p>
    </section>
  );
}
