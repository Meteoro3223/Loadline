import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { COPY } from "../copy.js";
import { primaryButtonClass, secondaryButtonClass } from "./ui.js";

// In-app confirmation dialog replacing window.confirm, whose native prompt
// shows the raw deployment domain ("loadline-….up.railway.app dice…").
// Callers await a boolean: `if (await confirm({…})) { … }`.

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel: string;
  tone?: "danger" | "primary";
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext);
  if (confirm === null) {
    throw new Error("useConfirm must be used inside ConfirmProvider");
  }
  return confirm;
}

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

/**
 * Single-slot queue for confirmation requests, kept pure so the
 * confirm/cancel/supersede behaviour is unit-testable without a DOM.
 * A new request supersedes a pending one, resolving it as cancelled.
 */
export function createConfirmQueue(onChange: (pending: PendingConfirm | null) => void): {
  request: ConfirmFn;
  settle: (value: boolean) => void;
} {
  let pending: PendingConfirm | null = null;
  return {
    request: (options) =>
      new Promise<boolean>((resolve) => {
        pending?.resolve(false);
        pending = { options, resolve };
        onChange(pending);
      }),
    settle: (value) => {
      pending?.resolve(value);
      pending = null;
      onChange(null);
    },
  };
}

const dangerConfirmClass =
  "rounded-full border border-danger-line bg-danger-bg px-4 py-2 text-sm font-semibold text-danger hover:bg-danger hover:text-on-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger";

export function ConfirmProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [queue] = useState(() => createConfirmQueue(setPending));
  const cancelRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<Element | null>(null);
  const titleId = useId();
  const bodyId = useId();

  const settle = useCallback((value: boolean) => queue.settle(value), [queue]);

  useEffect(() => {
    if (pending === null) {
      return;
    }
    previouslyFocused.current = document.activeElement;
    // Safe option first: focus Cancel so Enter/Space never deletes by reflex.
    cancelRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        settle(false);
        return;
      }
      if (event.key !== "Tab" || cardRef.current === null) {
        return;
      }
      const focusable = cardRef.current.querySelectorAll<HTMLElement>("button:not([disabled])");
      if (focusable.length === 0) {
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (first === undefined || last === undefined) {
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused.current instanceof HTMLElement) {
        previouslyFocused.current.focus();
      }
    };
  }, [pending, settle]);

  return (
    <ConfirmContext.Provider value={queue.request}>
      {children}
      {pending !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              settle(false);
            }
          }}
        >
          <div
            ref={cardRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={pending.options.body === undefined ? undefined : bodyId}
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl"
          >
            <h2 id={titleId} className="text-lg font-bold tracking-tight text-ink">
              {pending.options.title}
            </h2>
            {pending.options.body !== undefined && (
              <p id={bodyId} className="mt-2 text-sm leading-relaxed text-muted">
                {pending.options.body}
              </p>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                ref={cancelRef}
                type="button"
                className={secondaryButtonClass}
                onClick={() => settle(false)}
              >
                {COPY.dialogCancel}
              </button>
              <button
                type="button"
                className={
                  pending.options.tone === "primary" ? primaryButtonClass : dangerConfirmClass
                }
                onClick={() => settle(true)}
              >
                {pending.options.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
