import { NavLink, Outlet } from "react-router";
import { useWorkspace } from "../api/hooks.js";
import { APP_NAME, COPY } from "../copy.js";
import { Logo } from "../Logo.js";
import { ExportDataButton } from "./ExportDataButton.js";
import { DemoFooter } from "./DemoFooter.js";

const NAV_ITEMS = [
  { to: "/", label: COPY.navToday, end: true },
  { to: "/tareas", label: COPY.navTasks, end: false },
  { to: "/asignaturas", label: COPY.navCourses, end: false },
  { to: "/disponibilidad", label: COPY.navAvailability, end: false },
] as const;

function navLinkClassName({ isActive }: { isActive: boolean }): string {
  const base =
    "rounded-lg px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e9594]";
  return isActive
    ? `${base} bg-[#0a2a5e] text-white`
    : `${base} text-slate-700 hover:bg-slate-200 hover:text-[#0a2a5e]`;
}

// App shell: brand header, primary navigation and the routed page. The
// anonymous workspace session is resolved before rendering pages so their
// protected queries never race the session cookie.
export function AppLayout(): React.JSX.Element {
  const workspace = useWorkspace();

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <NavLink
            to="/"
            className="flex items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e9594]"
          >
            <Logo className="h-8 w-8" />
            <span className="text-xl font-bold text-[#0a2a5e]">{APP_NAME}</span>
          </NavLink>
          <nav aria-label={COPY.navLabel} className="flex flex-wrap items-center gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClassName}>
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        {workspace.isPending ? (
          <p aria-live="polite" className="text-sm text-slate-600">
            {COPY.workspaceLoading}
          </p>
        ) : workspace.isError ? (
          <div className="rounded-2xl bg-white p-6 shadow">
            <p className="text-sm font-medium text-red-900">{COPY.workspaceError}</p>
            <button
              type="button"
              onClick={() => void workspace.refetch()}
              className="mt-4 rounded-lg bg-[#0a2a5e] px-4 py-2 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e9594]"
            >
              {COPY.workspaceRetry}
            </button>
          </div>
        ) : (
          <Outlet />
        )}
      </main>

      {workspace.isPending || workspace.isError ? null : (
        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto w-full max-w-5xl px-4 py-4 sm:px-6">
            <ExportDataButton />
          </div>
        </footer>
      )}
      <DemoFooter />
    </div>
  );
}
