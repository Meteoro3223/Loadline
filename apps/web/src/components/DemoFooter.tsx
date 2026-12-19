import { useResetDemo } from "../api/hooks.js";
import { COPY } from "../copy.js";

// Discreet demo notice in the layout footer (P3-T1, PLAN section 9): the data
// is temporary and tied to this browser, and the example data can be restored
// with one confirmed action. The reset mutation invalidates every workspace
// query, so all screens repaint with the fresh seed.
export function DemoFooter(): React.JSX.Element {
  const resetDemo = useResetDemo();

  const handleReset = (): void => {
    if (window.confirm(COPY.demoResetConfirm)) {
      resetDemo.mutate();
    }
  };

  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <p className="min-w-0 flex-1 text-xs text-slate-500">{COPY.demoNotice}</p>
        <button
          type="button"
          onClick={handleReset}
          disabled={resetDemo.isPending}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-[#0a2a5e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e9594] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {resetDemo.isPending ? COPY.demoResetting : COPY.demoReset}
        </button>
        <p aria-live="polite" className="w-full text-xs">
          {resetDemo.isSuccess ? (
            <span className="font-medium text-teal-800">{COPY.demoResetDone}</span>
          ) : null}
          {resetDemo.isError ? (
            <span className="font-medium text-red-900">{COPY.demoResetError}</span>
          ) : null}
        </p>
      </div>
    </footer>
  );
}
