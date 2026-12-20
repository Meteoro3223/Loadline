import { COPY } from "../copy.js";

// Small shared building blocks for the P2-T8 screens: buttons, labelled
// fields with Spanish error text, and loading/error/empty states.

export const primaryButtonClass =
  "rounded-full bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-accent-dark disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const secondaryButtonClass =
  "rounded-full border border-chip-line bg-surface px-3.5 py-1.5 text-sm font-medium text-ink hover:border-accent hover:text-accent-dark disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const dangerButtonClass =
  "rounded-full border border-danger-line bg-surface px-3.5 py-1.5 text-sm font-medium text-danger hover:bg-danger-bg disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger";

export const inputClass =
  "w-full rounded-lg border border-chip-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-2 focus:outline-offset-0 focus:outline-accent";

interface FieldProps {
  id: string;
  label: string;
  error?: string | undefined;
  children: React.ReactNode;
}

export function Field({ id, label, error, children }: FieldProps): React.JSX.Element {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {error !== undefined && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-danger">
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
      <p aria-live="polite" className="text-sm text-muted">
        {loadingText}
      </p>
    );
  }
  if (isError) {
    return (
      <div className="rounded-xl border border-danger-line bg-danger-surface p-4">
        <p role="alert" className="text-sm font-medium text-danger">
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
        <h1 className="text-[34px] leading-tight font-extrabold tracking-tight text-ink">
          {title}
        </h1>
        <p className="mt-1 text-sm text-muted">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}
