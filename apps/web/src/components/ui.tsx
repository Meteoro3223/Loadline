import { COPY } from "../copy.js";

// Small shared building blocks for the P2-T8 screens: buttons, labelled
// fields with Spanish error text, and loading/error/empty states.

export const primaryButtonClass =
  "rounded-lg bg-[#0a2a5e] px-4 py-2 text-sm font-medium text-white hover:bg-[#0d3575] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e9594]";

export const secondaryButtonClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-[#0e9594] hover:text-[#0a2a5e] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e9594]";

export const dangerButtonClass =
  "rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500";

export const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0e9594] focus:outline-2 focus:outline-offset-0 focus:outline-[#0e9594]";

interface FieldProps {
  id: string;
  label: string;
  error?: string | undefined;
  children: React.ReactNode;
}

export function Field({ id, label, error, children }: FieldProps): React.JSX.Element {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {error !== undefined && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function fieldErrorProps(
  id: string,
  error: string | undefined,
): { "aria-invalid": boolean; "aria-describedby": string | undefined } {
  return {
    "aria-invalid": error !== undefined,
    "aria-describedby": error === undefined ? undefined : `${id}-error`,
  };
}

interface QueryStateProps {
  isPending: boolean;
  isError: boolean;
  loadingText: string;
  errorText: string;
  onRetry: () => void;
  children: React.ReactNode;
}

/** Loading / error-with-retry wrapper around a query-backed list. */
export function QueryState({
  isPending,
  isError,
  loadingText,
  errorText,
  onRetry,
  children,
}: QueryStateProps): React.JSX.Element {
  if (isPending) {
    return (
      <p aria-live="polite" className="text-sm text-slate-600">
        {loadingText}
      </p>
    );
  }
  if (isError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4">
        <p role="alert" className="text-sm font-medium text-red-900">
          {errorText}
        </p>
        <button type="button" onClick={onRetry} className={`${secondaryButtonClass} mt-3`}>
          {COPY.coursesRetry}
        </button>
      </div>
    );
  }
  return <>{children}</>;
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-[#0a2a5e]">{title}</h1>
        <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}
