import { useMemo, useState } from "react";
import type { TaskDto } from "@loadline/shared";
import type { CreateTaskRequest, ListTasksRequest, UpdateTaskRequest } from "../api/client.js";
import {
  useCompleteTask,
  useCourses,
  useCreateTask,
  useDeleteTask,
  useTasks,
  useUpdateTask,
  useWorkspace,
} from "../api/hooks.js";
import { useConfirm } from "../components/ConfirmDialog.js";
import { SessionTaskActions } from "../components/SessionTimer.js";
import { TaskForm } from "../components/TaskForm.js";
import {
  dangerButtonClass,
  Field,
  inputClass,
  PageHeader,
  primaryButtonClass,
  QueryState,
  secondaryButtonClass,
} from "../components/ui.js";
import { COPY, TASK_IMPORTANCE_LABELS, TASK_STATUS_LABELS, TASK_TYPE_LABELS } from "../copy.js";
import { formatDueDate, formatDuration } from "../lib/format.js";
import { workedVsEstimatedLabel } from "../lib/estimated-vs-real.js";

// Tasks screen (P2-T8): list ordered by due date (server-side), filter by
// status and course, create/edit/complete/reopen/delete.
export function TasksPage(): React.JSX.Element {
  const [statusFilter, setStatusFilter] = useState<"" | TaskDto["status"]>("");
  const [courseFilter, setCourseFilter] = useState("");
  const [editing, setEditing] = useState<TaskDto | null | "new">(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const workspace = useWorkspace();
  const timeZone = workspace.data?.workspace.timezone ?? "Europe/Madrid";
  const courses = useCourses("all");
  const filters: ListTasksRequest = {
    ...(statusFilter === "" ? {} : { status: statusFilter }),
    ...(courseFilter === "" ? {} : { courseId: courseFilter }),
  };
  const tasks = useTasks(filters);
  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const completeTask = useCompleteTask();
  const deleteTask = useDeleteTask();
  const confirm = useConfirm();
  const isMutating =
    createTask.isPending || updateTask.isPending || completeTask.isPending || deleteTask.isPending;

  const courseById = useMemo(
    () => new Map((courses.data ?? []).map((course) => [course.id, course])),
    [courses.data],
  );
  const activeCourses = useMemo(
    () => (courses.data ?? []).filter((course) => course.archivedAt === null),
    [courses.data],
  );

  async function handleSubmit(input: CreateTaskRequest | UpdateTaskRequest): Promise<void> {
    if (editing === "new") {
      await createTask.mutateAsync(input as CreateTaskRequest);
    } else if (editing !== null) {
      await updateTask.mutateAsync({ id: editing.id, input: input as UpdateTaskRequest });
    }
    setEditing(null);
  }

  async function runAction(action: () => Promise<unknown>): Promise<void> {
    setActionError(null);
    try {
      await action();
    } catch {
      setActionError(COPY.actionError);
    }
  }

  const list = tasks.data ?? [];
  const hasFilters = statusFilter !== "" || courseFilter !== "";

  return (
    <section>
      <PageHeader
        title={COPY.tasksTitle}
        subtitle={COPY.tasksSubtitle}
        action={
          <button type="button" className={primaryButtonClass} onClick={() => setEditing("new")}>
            {COPY.tasksNew}
          </button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Field id="tasks-filter-status" label={COPY.tasksFilterStatus}>
          <select
            id="tasks-filter-status"
            className={inputClass}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as "" | TaskDto["status"])}
          >
            <option value="">{COPY.tasksFilterAllStatuses}</option>
            <option value="TODO">{TASK_STATUS_LABELS.TODO}</option>
            <option value="IN_PROGRESS">{TASK_STATUS_LABELS.IN_PROGRESS}</option>
            <option value="DONE">{TASK_STATUS_LABELS.DONE}</option>
          </select>
        </Field>
        <Field id="tasks-filter-course" label={COPY.tasksFilterCourse}>
          <select
            id="tasks-filter-course"
            className={inputClass}
            value={courseFilter}
            onChange={(event) => setCourseFilter(event.target.value)}
          >
            <option value="">{COPY.tasksFilterAllCourses}</option>
            {(courses.data ?? []).map((course) => (
              <option key={course.id} value={course.id}>
                {course.archivedAt === null
                  ? course.name
                  : `${course.name} (${COPY.courseArchivedBadge.toLowerCase()})`}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {editing !== null && (
        <TaskForm
          key={editing === "new" ? "new" : editing.id}
          task={editing === "new" ? null : editing}
          activeCourses={activeCourses}
          timeZone={timeZone}
          isSaving={createTask.isPending || updateTask.isPending}
          onSubmit={handleSubmit}
          onCancel={() => setEditing(null)}
        />
      )}

      {actionError !== null && (
        <p role="alert" className="mb-4 rounded-lg bg-danger-surface px-3 py-2 text-sm text-danger">
          {actionError}
        </p>
      )}

      <QueryState
        isPending={tasks.isPending}
        isError={tasks.isError}
        loadingText={COPY.tasksLoading}
        errorText={COPY.tasksError}
        onRetry={() => void tasks.refetch()}
      >
        {list.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-center">
            <p className="text-sm text-muted">{COPY.tasksEmpty}</p>
            {!hasFilters && (
              <button
                type="button"
                className={`${primaryButtonClass} mt-4`}
                onClick={() => setEditing("new")}
              >
                {COPY.tasksCreateFirst}
              </button>
            )}
          </div>
        ) : (
          <ul className="grid gap-3">
            {list.map((task) => {
              const course = task.courseId === null ? undefined : courseById.get(task.courseId);
              const done = task.status === "DONE";
              return (
                <li
                  key={task.id}
                  className="rounded-xl border border-line bg-surface p-4"
                  style={
                    course === undefined ? undefined : { borderLeft: `6px solid ${course.color}` }
                  }
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      className={`font-semibold text-ink ${done ? "line-through opacity-60" : ""}`}
                    >
                      {task.title}
                    </h2>
                    <span className="rounded-full bg-surface-soft px-2 py-0.5 text-xs font-medium text-muted">
                      {TASK_STATUS_LABELS[task.status]}
                    </span>
                    <span className="rounded-full bg-soft px-2 py-0.5 text-xs font-medium text-accent-dark">
                      {TASK_TYPE_LABELS[task.type]}
                    </span>
                    <span className="rounded-full bg-alert-bg px-2 py-0.5 text-xs font-medium text-warn">
                      {TASK_IMPORTANCE_LABELS[task.importance]}
                    </span>
                  </div>
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                    {course !== undefined ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: course.color }}
                        />
                        {course.name}
                      </span>
                    ) : (
                      <span>{COPY.taskNoCourse}</span>
                    )}
                    <span>
                      {COPY.taskDueLabel}: {formatDueDate(task.dueAt, timeZone)}
                    </span>
                    <span>
                      {COPY.taskRemainingLabel}: {formatDuration(task.remainingMinutes)}
                    </span>
                    {workedVsEstimatedLabel(task.workedMinutes, task.estimatedMinutes) !== null ? (
                      <span>
                        {workedVsEstimatedLabel(task.workedMinutes, task.estimatedMinutes)}
                      </span>
                    ) : null}
                  </p>
                  {task.description !== null && task.description !== "" && (
                    <p className="mt-2 text-sm text-muted">{task.description}</p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {!done && <SessionTaskActions task={task} />}
                    {done ? (
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        disabled={isMutating}
                        onClick={() =>
                          void runAction(() =>
                            updateTask.mutateAsync({ id: task.id, input: { status: "TODO" } }),
                          )
                        }
                      >
                        {COPY.taskReopen}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        disabled={isMutating}
                        onClick={() => void runAction(() => completeTask.mutateAsync(task.id))}
                      >
                        {COPY.taskComplete}
                      </button>
                    )}
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      disabled={isMutating}
                      onClick={() => setEditing(task)}
                    >
                      {COPY.taskEdit}
                    </button>
                    <button
                      type="button"
                      className={dangerButtonClass}
                      disabled={isMutating}
                      onClick={() => {
                        void (async () => {
                          const confirmed = await confirm({
                            title: COPY.taskDeleteTitle(task.title),
                            body: COPY.dialogIrreversible,
                            confirmLabel: COPY.taskDelete,
                          });
                          if (confirmed) {
                            await runAction(() => deleteTask.mutateAsync(task.id));
                          }
                        })();
                      }}
                    >
                      {COPY.taskDelete}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </QueryState>
    </section>
  );
}
