import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UseMutationResult, UseQueryResult } from "@tanstack/react-query";
import type {
  AvailabilityDto,
  CourseDto,
  DemoResetResponseDto,
  TaskDto,
  TodayDto,
} from "@loadline/shared";
import { api } from "./client.js";
import type {
  ActiveSessionDto,
  CreateCourseRequest,
  CreateTaskRequest,
  HealthDto,
  ListCoursesRequest,
  ListTasksRequest,
  ManualSessionRequest,
  StopSessionRequest,
  StopSessionResult,
  StudySessionDto,
  UpdateAvailabilityRequest,
  UpdateCourseRequest,
  UpdateTaskRequest,
  WorkspaceDto,
} from "./client.js";

// TanStack Query hooks over the typed client (P2-T7), ready for the P2-T8
// screens. Query keys are stable and normalised (defaults filled in) so the
// same logical query never splits into two cache entries.

export const queryKeys = {
  health: ["health"] as const,
  workspace: ["workspace"] as const,
  courses: (archived: NonNullable<ListCoursesRequest["archived"]>) =>
    ["courses", { archived }] as const,
  coursesAll: ["courses"] as const,
  tasks: (filters: Required<Pick<ListTasksRequest, "sort">> & ListTasksRequest) =>
    ["tasks", filters] as const,
  tasksAll: ["tasks"] as const,
  task: (id: string) => ["task", id] as const,
  availability: ["availability"] as const,
  today: ["today"] as const,
  activeSession: ["sessions", "active"] as const,
  taskSessions: (taskId: string) => ["sessions", "task", taskId] as const,
};

// Any task or availability change can reorder the Today ranking, so those
// mutations invalidate it alongside their own lists.
async function invalidateToday(queryClient: ReturnType<typeof useQueryClient>): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: queryKeys.today });
}

export function useHealth(): UseQueryResult<HealthDto> {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: ({ signal }) => api.health({ signal }),
    retry: 1,
  });
}

// Resolves the anonymous workspace session before any protected query runs.
// The session cookie is stable, so the result never goes stale in practice.
export function useWorkspace(): UseQueryResult<WorkspaceDto> {
  return useQuery({
    queryKey: queryKeys.workspace,
    queryFn: ({ signal }) => api.getWorkspace({ signal }),
    staleTime: Number.POSITIVE_INFINITY,
    retry: 1,
  });
}

export function useCourses(
  archived: NonNullable<ListCoursesRequest["archived"]> = "false",
): UseQueryResult<CourseDto[]> {
  return useQuery({
    queryKey: queryKeys.courses(archived),
    queryFn: ({ signal }) => api.listCourses({ archived }, { signal }),
  });
}

export function useCreateCourse(): UseMutationResult<CourseDto, Error, CreateCourseRequest> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCourseRequest) => api.createCourse(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.coursesAll });
      await invalidateToday(queryClient);
    },
  });
}

export interface UpdateCourseVariables {
  id: string;
  input: UpdateCourseRequest;
}

export function useUpdateCourse(): UseMutationResult<CourseDto, Error, UpdateCourseVariables> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: UpdateCourseVariables) => api.updateCourse(id, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.coursesAll });
      await invalidateToday(queryClient);
    },
  });
}

export function useDeleteCourse(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteCourse(id),
    onSuccess: async () => {
      // Deleting a course unassigns its tasks server-side, so task lists
      // are stale too.
      await queryClient.invalidateQueries({ queryKey: queryKeys.coursesAll });
      await queryClient.invalidateQueries({ queryKey: queryKeys.tasksAll });
      await invalidateToday(queryClient);
    },
  });
}

export function useTasks(filters: ListTasksRequest = {}): UseQueryResult<TaskDto[]> {
  const normalised = { sort: "dueAt" as const, ...filters };
  return useQuery({
    queryKey: queryKeys.tasks(normalised),
    queryFn: ({ signal }) => api.listTasks(normalised, { signal }),
  });
}

export function useTask(id: string, enabled = true): UseQueryResult<TaskDto> {
  return useQuery({
    queryKey: queryKeys.task(id),
    queryFn: ({ signal }) => api.getTask(id, { signal }),
    enabled: enabled && id !== "",
  });
}

export function useCreateTask(): UseMutationResult<TaskDto, Error, CreateTaskRequest> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTaskRequest) => api.createTask(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.tasksAll });
      await invalidateToday(queryClient);
    },
  });
}

export interface UpdateTaskVariables {
  id: string;
  input: UpdateTaskRequest;
}

export function useUpdateTask(): UseMutationResult<TaskDto, Error, UpdateTaskVariables> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: UpdateTaskVariables) => api.updateTask(id, input),
    onSuccess: async (task) => {
      queryClient.setQueryData(queryKeys.task(task.id), task);
      await queryClient.invalidateQueries({ queryKey: queryKeys.tasksAll });
      await invalidateToday(queryClient);
    },
  });
}

export function useCompleteTask(): UseMutationResult<TaskDto, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.updateTask(id, { status: "DONE" }),
    onSuccess: async (task) => {
      queryClient.setQueryData(queryKeys.task(task.id), task);
      await queryClient.invalidateQueries({ queryKey: queryKeys.tasksAll });
      await invalidateToday(queryClient);
    },
  });
}

export function useDeleteTask(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteTask(id),
    onSuccess: async (_data, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.task(id) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.tasksAll });
      await invalidateToday(queryClient);
    },
  });
}

export function useAvailability(): UseQueryResult<AvailabilityDto> {
  return useQuery({
    queryKey: queryKeys.availability,
    queryFn: ({ signal }) => api.getAvailability({ signal }),
  });
}

export function useUpdateAvailability(): UseMutationResult<
  AvailabilityDto,
  Error,
  UpdateAvailabilityRequest
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateAvailabilityRequest) => api.updateAvailability(input),
    onSuccess: async (availability) => {
      queryClient.setQueryData(queryKeys.availability, availability);
      await invalidateToday(queryClient);
    },
  });
}

export function useToday(): UseQueryResult<TodayDto> {
  return useQuery({
    queryKey: queryKeys.today,
    queryFn: ({ signal }) => api.today({ signal }),
  });
}

// --- Study sessions (P4-T4) -------------------------------------------------
// The open session is server state: fetched on load so the timer bar
// reappears after a reload, and re-anchored on every transition response.

export function useActiveSession(enabled: boolean): UseQueryResult<ActiveSessionDto | null> {
  return useQuery({
    queryKey: queryKeys.activeSession,
    queryFn: ({ signal }) => api.getActiveSession({ signal }),
    enabled,
    staleTime: 0,
  });
}

async function invalidateSessionState(
  queryClient: ReturnType<typeof useQueryClient>,
): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: queryKeys.activeSession });
  await queryClient.invalidateQueries({ queryKey: queryKeys.tasksAll });
  await invalidateToday(queryClient);
}

export function useStartSession(): UseMutationResult<StudySessionDto, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => api.startSession(taskId),
    onSuccess: () => {
      // Not awaited: the mode picker should close as soon as the session
      // exists, not after every refetch lands.
      void invalidateSessionState(queryClient);
    },
  });
}

export function usePauseSession(): UseMutationResult<StudySessionDto, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => api.pauseSession(sessionId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.activeSession });
    },
  });
}

export function useResumeSession(): UseMutationResult<StudySessionDto, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => api.resumeSession(sessionId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.activeSession });
    },
  });
}

export interface StopSessionVariables {
  sessionId: string;
  input: StopSessionRequest;
}

export function useStopSession(): UseMutationResult<
  StopSessionResult,
  Error,
  StopSessionVariables
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, input }: StopSessionVariables) => api.stopSession(sessionId, input),
    onSuccess: async (result) => {
      queryClient.setQueryData(queryKeys.task(result.task.id), result.task);
      await invalidateSessionState(queryClient);
    },
  });
}

export interface ManualSessionVariables {
  taskId: string;
  input: ManualSessionRequest;
}

export function useManualSession(): UseMutationResult<
  { session: StudySessionDto; task?: TaskDto },
  Error,
  ManualSessionVariables
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, input }: ManualSessionVariables) => api.addManualSession(taskId, input),
    onSuccess: async (result) => {
      if (result.task !== undefined) {
        queryClient.setQueryData(queryKeys.task(result.task.id), result.task);
      }
      await invalidateSessionState(queryClient);
    },
  });
}

// Restoring the demo replaces every workspace row, so all cached courses,
// tasks, availability and the ranking are stale. Individual task entries are
// dropped outright: their ids no longer exist server-side.
export function useResetDemo(): UseMutationResult<DemoResetResponseDto, Error, void> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.resetDemo(),
    onSuccess: async () => {
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] === "task",
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.coursesAll });
      await queryClient.invalidateQueries({ queryKey: queryKeys.tasksAll });
      await queryClient.invalidateQueries({ queryKey: queryKeys.availability });
      await queryClient.invalidateQueries({ queryKey: queryKeys.activeSession });
      await invalidateToday(queryClient);
    },
  });
}
