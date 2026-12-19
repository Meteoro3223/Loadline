import { useHealth } from "../api/hooks.js";
import { COPY } from "../copy.js";
import { PlaceholderPage } from "./PlaceholderPage.js";

// Today placeholder (ranking arrives in P2-T9). Keeps the service health
// card that used to be the whole app, now driven by TanStack Query.
export function TodayPage(): React.JSX.Element {
  const health = useHealth();

  return (
    <PlaceholderPage title={COPY.todayTitle} body={COPY.todayPlaceholder}>
      <section
        aria-live="polite"
        aria-busy={health.isPending}
        className="mt-6 rounded-xl border border-slate-200 p-4"
      >
        <h2 className="text-base font-semibold text-slate-700">{COPY.healthTitle}</h2>
        <p className="mt-1 text-sm text-slate-600">{COPY.healthSubtitle}</p>

        {health.isPending ? <p className="mt-4 text-sm">{COPY.healthLoading}</p> : null}
        {health.data?.status === "ok" ? (
          <p className="mt-4 rounded-lg bg-green-100 px-3 py-2 text-sm font-medium text-green-900">
            {COPY.healthOk} ({COPY.dbLabel}: {health.data.db})
          </p>
        ) : null}
        {health.data?.status === "degraded" ? (
          <div className="mt-4 rounded-lg bg-amber-100 px-3 py-2">
            <p className="text-sm font-medium text-amber-900">{COPY.healthDegraded}</p>
            <p className="mt-1 text-xs text-amber-800">
              {COPY.apiLabel}: degraded · {COPY.dbLabel}: {health.data.db}
            </p>
          </div>
        ) : null}
        {health.isError ? (
          <p className="mt-4 rounded-lg bg-red-100 px-3 py-2 text-sm font-medium text-red-900">
            {COPY.healthError}
          </p>
        ) : null}

        {health.isError || health.data?.status === "degraded" ? (
          <button
            type="button"
            onClick={() => void health.refetch()}
            className="mt-4 rounded-lg bg-[#0a2a5e] px-4 py-2 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e9594]"
          >
            {COPY.healthRetry}
          </button>
        ) : null}
      </section>
    </PlaceholderPage>
  );
}
