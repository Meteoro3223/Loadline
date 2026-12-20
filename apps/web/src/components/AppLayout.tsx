import { NavLink, Outlet } from "react-router";
import { useWorkspace } from "../api/hooks.js";
import { APP_NAME, COPY } from "../copy.js";
import { Logo } from "../Logo.js";
import { ExportDataButton } from "./ExportDataButton.js";
import { DemoFooter } from "./DemoFooter.js";
import { ThemeToggle } from "./ThemeToggle.js";

const NAV_ITEMS = [
  { to: "/", label: COPY.navToday, end: true },
  { to: "/tareas", label: COPY.navTasks, end: false },
  { to: "/asignaturas", label: COPY.navCourses, end: false },
  { to: "/disponibilidad", label: COPY.navAvailability, end: false },
] as const;

function navLinkClassName({ isActive }: { isActive: boolean }): string {
  const base =
    "rounded-full px-3.5 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  return isActive
    ? `${base} bg-accent-dark font-semibold text-on-accent`
    : `${base} text-muted hover:bg-soft hover:text-accent-dark`;
}

// App shell: brand header, primary navigation and the routed page. The
// anonymous workspace session is resolved before rendering pages so their
// protected queries never race the session cookie.
export function AppLayout(): React.JSX.Element {
  const workspace = useWorkspace();

  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <NavLink
            to="/"
            className="flex items-center gap-2 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Logo className="h-8 w-8 text-ink" />
            <span className="text-xl font-extrabold tracking-tight text-accent-dark">
              {APP_NAME}
            </span>
          </NavLink>
          <nav aria-label={COPY.navLabel} className="flex flex-wrap items-center gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClassName}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        {workspace.isPending ? (
          <p aria-live="polite" className="text-sm text-muted">
            {COPY.workspaceLoading}
          </p>
        ) : workspace.isError ? (
          <div className="rounded-xl border border-line bg-surface p-6">
            <p className="text-sm font-medium text-danger">{COPY.workspaceError}</p>
            <button
              type="button"
              onClick={() => void workspace.refetch()}
              className="mt-4 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-accent-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {COPY.workspaceRetry}
            </button>
          </div>
        ) : (
          <Outlet />
        )}
      </main>

      {workspace.isPending || workspace.isError ? null : (
        <footer className="border-t border-line bg-surface">
          <div className="mx-auto w-full max-w-5xl px-4 py-4 sm:px-6">
            <ExportDataButton />
          </div>
        </footer>
      )}
      <DemoFooter />
    </div>
  );
}
