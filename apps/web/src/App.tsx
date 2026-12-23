import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { AppLayout } from "./components/AppLayout.js";
import { ConfirmProvider } from "./components/ConfirmDialog.js";
import { SessionTimerProvider } from "./components/SessionTimer.js";
import { AvailabilityPage } from "./pages/AvailabilityPage.js";
import { CoursesPage } from "./pages/CoursesPage.js";
import { NotFoundPage } from "./pages/NotFoundPage.js";
import { TasksPage } from "./pages/TasksPage.js";
import { TodayPage } from "./pages/TodayPage.js";

// App structure (P2-T7): TanStack Query for server state, React Router for
// the four main sections. Screens themselves land in P2-T8/P2-T9.
export function App(): React.JSX.Element {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ConfirmProvider>
        <SessionTimerProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<AppLayout />}>
                <Route index element={<TodayPage />} />
                <Route path="tareas" element={<TasksPage />} />
                <Route path="asignaturas" element={<CoursesPage />} />
                <Route path="disponibilidad" element={<AvailabilityPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </SessionTimerProvider>
      </ConfirmProvider>
    </QueryClientProvider>
  );
}
