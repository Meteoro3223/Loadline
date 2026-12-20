import { useState } from "react";
import { api } from "../api/client.js";
import { COPY } from "../copy.js";

// Discreet backup action in the layout footer (P3-T7): downloads the whole
// workspace as JSON. The explanation matters as much as the button — while
// there are no accounts, this file is the user's only copy if the browser
// cookie is lost.
// Triggers a browser download of `blob` under `filename` via a temporary
// object URL and anchor click.
function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ExportDataButton(): React.JSX.Element {
  const [isPending, setIsPending] = useState(false);
  const [hasError, setHasError] = useState(false);

  async function handleExport(): Promise<void> {
    setIsPending(true);
    setHasError(false);
    try {
      const { blob, filename } = await api.exportWorkspace();
      triggerDownload(blob, filename);
    } catch {
      setHasError(true);
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink">{COPY.exportTitle}</p>
        <p className="mt-0.5 text-xs text-muted">{COPY.exportBody}</p>
        {hasError ? (
          <p role="alert" className="mt-1 text-xs font-medium text-danger">
            {COPY.exportError}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        disabled={isPending}
        aria-busy={isPending}
        onClick={() => void handleExport()}
        className="shrink-0 rounded-full border border-chip-line bg-surface px-3 py-2 text-sm font-medium text-ink hover:border-accent hover:text-accent-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60"
      >
        {isPending ? COPY.exportPending : COPY.exportAction}
      </button>
    </div>
  );
}
