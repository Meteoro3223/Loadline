import { useState } from "react";
import type { CourseDto, TaskDto } from "@loadline/shared";
import { ApiClientError } from "../api/client.js";
import type { CreateTaskRequest, UpdateTaskRequest } from "../api/client.js";
import { COPY, TASK_IMPORTANCE_LABELS, TASK_STATUS_LABELS, TASK_TYPE_LABELS } from "../copy.js";
import { buildTaskPayload, emptyTaskFormState, taskToFormState } from "../lib/task-form.js";
import type { TaskFormErrors, TaskFormState } from "../lib/task-form.js";
import {
  Field,
  fieldErrorProps,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./ui.js";

interface TaskFormProps {
  task: TaskDto | null; // null creates a new task
  activeCourses: readonly CourseDto[];
  timeZone: string;
  isSaving: boolean;
  onSubmit: (input: CreateTaskRequest | UpdateTaskRequest) => Promise<void>;
  onCancel: () => void;
}

const TASK_TYPES = Object.keys(TASK_TYPE_LABELS) as TaskDto["type"][];
const IMPORTANCES = Object.keys(TASK_IMPORTANCE_LABELS) as TaskDto["importance"][];
const STATUSES = Object.keys(TASK_STATUS_LABELS) as TaskDto["status"][];

export function TaskForm({
  task,
  activeCourses,
  timeZone,
  isSaving,
  onSubmit,
  onCancel,
}: TaskFormProps): React.JSX.Element {
  const mode = task === null ? "create" : "edit";
  const [state, setState] = useState<TaskFormState>(() =>
    task === null ? emptyTaskFormState() : taskToFormState(task, timeZone),
  );
  const [errors, setErrors] = useState<TaskFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  function update<K extends keyof TaskFormState>(field: K, value: TaskFormState[K]): void {
    setState((previous) => ({ ...previous, [field]: value }));
  }

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const result = buildTaskPayload(state, timeZone, mode);
    if (result.payload === null) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setServerError(null);
    try {
      await onSubmit(result.payload as CreateTaskRequest | UpdateTaskRequest);
    } catch (error) {
      setServerError(
        error instanceof ApiClientError
          ? `${COPY.formServerError} (${error.message})`
          : COPY.actionError,
      );
    }
  }

  // If the task's course was archived after assignment it is not in the
  // active list; keep it selectable so editing does not silently unassign.
  const courseOptions =
    state.courseId !== "" && !activeCourses.some((course) => course.id === state.courseId)
      ? [...activeCourses, { id: state.courseId, name: COPY.taskArchivedCourse } as CourseDto]
      : activeCourses;

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow"
      aria-label={task === null ? COPY.taskFormCreateTitle : COPY.taskFormEditTitle}
    >
      <h2 className="mb-4 text-lg font-semibold text-[#0a2a5e]">
        {task === null ? COPY.taskFormCreateTitle : COPY.taskFormEditTitle}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id="task-title" label={COPY.taskTitleLabel} error={errors.title}>
            <input
              id="task-title"
              className={inputClass}
              value={state.title}
              onChange={(event) => update("title", event.target.value)}
              autoFocus
              {...fieldErrorProps("task-title", errors.title)}
            />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field id="task-description" label={COPY.taskDescriptionLabel} error={errors.description}>
            <textarea
              id="task-description"
              className={inputClass}
              rows={3}
              value={state.description}
              onChange={(event) => update("description", event.target.value)}
              {...fieldErrorProps("task-description", errors.description)}
            />
          </Field>
        </div>
        <Field id="task-course" label={COPY.taskCourseLabel}>
          <select
            id="task-course"
            className={inputClass}
            value={state.courseId}
            onChange={(event) => update("courseId", event.target.value)}
          >
            <option value="">{COPY.taskNoCourse}</option>
            {courseOptions.map((course) => (
              <option key={course.id} value={course.id}>
                {course.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="task-due" label={COPY.taskDueAtLabel} error={errors.dueAtLocal}>
          <input
            id="task-due"
            type="datetime-local"
            className={inputClass}
            value={state.dueAtLocal}
            onChange={(event) => update("dueAtLocal", event.target.value)}
            {...fieldErrorProps("task-due", errors.dueAtLocal)}
          />
        </Field>
        <Field id="task-type" label={COPY.taskTypeLabel}>
          <select
            id="task-type"
            className={inputClass}
            value={state.type}
            onChange={(event) => update("type", event.target.value as TaskDto["type"])}
          >
            {TASK_TYPES.map((type) => (
              <option key={type} value={type}>
                {TASK_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="task-importance" label={COPY.taskImportanceLabel}>
          <select
            id="task-importance"
            className={inputClass}
            value={state.importance}
            onChange={(event) => update("importance", event.target.value as TaskDto["importance"])}
          >
            {IMPORTANCES.map((importance) => (
              <option key={importance} value={importance}>
                {TASK_IMPORTANCE_LABELS[importance]}
              </option>
            ))}
          </select>
        </Field>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">
            {COPY.taskEstimateLabel}
          </legend>
          <div className="flex gap-2">
            <div className="flex-1">
              <label htmlFor="task-estimate-hours" className="sr-only">
                {COPY.taskHoursLabel}
              </label>
              <input
                id="task-estimate-hours"
                type="number"
                min={0}
                inputMode="numeric"
                className={inputClass}
                value={state.estimateHours}
                onChange={(event) => update("estimateHours", event.target.value)}
                {...fieldErrorProps("task-estimate-hours", errors.estimateHours)}
              />
            </div>
            <span aria-hidden="true" className="self-center text-sm text-slate-500">
              h
            </span>
            <div className="flex-1">
              <label htmlFor="task-estimate-minutes" className="sr-only">
                {COPY.taskMinutesLabel}
              </label>
              <input
                id="task-estimate-minutes"
                type="number"
                min={0}
                inputMode="numeric"
                className={inputClass}
                value={state.estimateMinutes}
                onChange={(event) => update("estimateMinutes", event.target.value)}
              />
            </div>
            <span aria-hidden="true" className="self-center text-sm text-slate-500">
              min
            </span>
          </div>
          {errors.estimateHours !== undefined && (
            <p id="task-estimate-hours-error" role="alert" className="mt-1 text-sm text-red-700">
              {errors.estimateHours}
            </p>
          )}
        </fieldset>
        {mode === "edit" && (
          <>
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">
                {COPY.taskRemainingFormLabel}
              </legend>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label htmlFor="task-remaining-hours" className="sr-only">
                    {COPY.taskHoursLabel}
                  </label>
                  <input
                    id="task-remaining-hours"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    className={inputClass}
                    value={state.remainingHours}
                    onChange={(event) => update("remainingHours", event.target.value)}
                    {...fieldErrorProps("task-remaining-hours", errors.remainingHours)}
                  />
                </div>
                <span aria-hidden="true" className="self-center text-sm text-slate-500">
                  h
                </span>
                <div className="flex-1">
                  <label htmlFor="task-remaining-minutes" className="sr-only">
                    {COPY.taskMinutesLabel}
                  </label>
                  <input
                    id="task-remaining-minutes"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    className={inputClass}
                    value={state.remainingMinutes}
                    onChange={(event) => update("remainingMinutes", event.target.value)}
                  />
                </div>
                <span aria-hidden="true" className="self-center text-sm text-slate-500">
                  min
                </span>
              </div>
              {errors.remainingHours !== undefined && (
                <p
                  id="task-remaining-hours-error"
                  role="alert"
                  className="mt-1 text-sm text-red-700"
                >
                  {errors.remainingHours}
                </p>
              )}
            </fieldset>
            <Field id="task-status" label={COPY.taskStatusLabel}>
              <select
                id="task-status"
                className={inputClass}
                value={state.status}
                onChange={(event) => update("status", event.target.value as TaskDto["status"])}
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {TASK_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
      </div>
      {serverError !== null && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">
          {serverError}
        </p>
      )}
      <div className="mt-5 flex gap-2">
        <button type="submit" disabled={isSaving} className={primaryButtonClass}>
          {isSaving ? COPY.formSaving : COPY.formSave}
        </button>
        <button type="button" onClick={onCancel} className={secondaryButtonClass}>
          {COPY.formCancel}
        </button>
      </div>
    </form>
  );
}
