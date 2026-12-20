import { useResetDemo } from "../api/hooks.js";
import { COPY } from "../copy.js";
import { useConfirm } from "./ConfirmDialog.js";

// Discreet demo notice in the layout footer (P3-T1, PLAN section 9): the data
// is temporary and tied to this browser, and the example data can be restored
// with one confirmed action. The reset mutation invalidates every workspace
// query, so all screens repaint with the fresh seed.
export function DemoFooter(): React.JSX.Element {
  const resetDemo = useResetDemo();
  const confirm = useConfirm();

  const handleReset = async (): Promise<void> => {
    const confirmed = await confirm({
      title: COPY.demoResetTitle,
      body: COPY.demoResetBody,
      confirmLabel: COPY.demoReset,
    });
    if (confirmed) {
      resetDemo.mutate();
    }
  };

  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <p className="min-w-0 flex-1 text-xs text-muted">{COPY.demoNotice}</p>
        <button
          type="button"
          onClick={() => void handleReset()}
          disabled={resetDemo.isPending}
          className="rounded-full border border-chip-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink hover:border-accent hover:text-accent-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          {resetDemo.isPending ? COPY.demoResetting : COPY.demoReset}
        </button>
        <p aria-live="polite" className="w-full text-xs">
          {resetDemo.isSuccess ? (
            <span className="font-medium text-accent-dark">{COPY.demoResetDone}</span>
          ) : null}
          {resetDemo.isError ? (
            <span className="font-medium text-danger">{COPY.demoResetError}</span>
          ) : null}
        </p>
      </div>
    </footer>
  );
}
