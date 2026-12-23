import { useState } from "react";
import type { CourseDto } from "@loadline/shared";
import type { CreateCourseRequest, UpdateCourseRequest } from "../api/client.js";
import { useCourses, useCreateCourse, useDeleteCourse, useUpdateCourse } from "../api/hooks.js";
import { useConfirm } from "../components/ConfirmDialog.js";
import { CourseForm } from "../components/CourseForm.js";
import {
  dangerButtonClass,
  PageHeader,
  primaryButtonClass,
  QueryState,
  secondaryButtonClass,
} from "../components/ui.js";
import { COPY } from "../copy.js";
import { workedVsEstimatedLabel } from "../lib/estimated-vs-real.js";

// Courses screen (P2-T8): list active courses, optionally archived ones,
// with create/edit/archive/delete.
export function CoursesPage(): React.JSX.Element {
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<CourseDto | null | "new">(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const courses = useCourses(showArchived ? "all" : "false");
  const createCourse = useCreateCourse();
  const updateCourse = useUpdateCourse();
  const deleteCourse = useDeleteCourse();
  const confirm = useConfirm();
  const isMutating = createCourse.isPending || updateCourse.isPending || deleteCourse.isPending;

  async function handleSubmit(input: CreateCourseRequest | UpdateCourseRequest): Promise<void> {
    if (editing === "new") {
      await createCourse.mutateAsync(input as CreateCourseRequest);
    } else if (editing !== null) {
      await updateCourse.mutateAsync({ id: editing.id, input: input as UpdateCourseRequest });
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

  const list = courses.data ?? [];

  return (
    <section>
      <PageHeader
        title={COPY.coursesTitle}
        subtitle={COPY.coursesSubtitle}
        action={
          <button type="button" className={primaryButtonClass} onClick={() => setEditing("new")}>
            {COPY.coursesNew}
          </button>
        }
      />

      <label className="mb-4 flex cursor-pointer items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          className="h-4 w-4 accent-accent"
          checked={showArchived}
          onChange={(event) => setShowArchived(event.target.checked)}
        />
        {COPY.coursesShowArchived}
      </label>

      {editing !== null && (
        <CourseForm
          key={editing === "new" ? "new" : editing.id}
          course={editing === "new" ? null : editing}
          isSaving={createCourse.isPending || updateCourse.isPending}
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
        isPending={courses.isPending}
        isError={courses.isError}
        loadingText={COPY.coursesLoading}
        errorText={COPY.coursesError}
        onRetry={() => void courses.refetch()}
      >
        {list.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-center">
            <p className="text-sm text-muted">
              {showArchived ? COPY.coursesEmptyArchived : COPY.coursesEmpty}
            </p>
            {!showArchived && (
              <button
                type="button"
                className={`${primaryButtonClass} mt-4`}
                onClick={() => setEditing("new")}
              >
                {COPY.coursesCreateFirst}
              </button>
            )}
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {list.map((course) => (
              <li
                key={course.id}
                className="rounded-xl border border-line bg-surface p-4"
                style={{ borderLeft: `6px solid ${course.color}` }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: course.color }}
                  />
                  <h2 className="font-semibold text-ink">{course.name}</h2>
                  {course.code !== null && (
                    <span className="rounded-full bg-surface-soft px-2 py-0.5 text-xs font-medium text-muted">
                      {course.code}
                    </span>
                  )}
                  {course.archivedAt !== null && (
                    <span className="rounded-full bg-warn-bg px-2 py-0.5 text-xs font-medium text-warn">
                      {COPY.courseArchivedBadge}
                    </span>
                  )}
                </div>
                {workedVsEstimatedLabel(course.workedMinutes, course.estimatedMinutes) !== null ? (
                  <p className="mt-2 text-sm text-muted">
                    {workedVsEstimatedLabel(course.workedMinutes, course.estimatedMinutes)}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    disabled={isMutating}
                    onClick={() => setEditing(course)}
                  >
                    {COPY.courseEdit}
                  </button>
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    disabled={isMutating}
                    onClick={() =>
                      void runAction(() =>
                        updateCourse.mutateAsync({
                          id: course.id,
                          input: { archived: course.archivedAt === null },
                        }),
                      )
                    }
                  >
                    {course.archivedAt === null ? COPY.courseArchive : COPY.courseUnarchive}
                  </button>
                  <button
                    type="button"
                    className={dangerButtonClass}
                    disabled={isMutating}
                    onClick={() => {
                      void (async () => {
                        const confirmed = await confirm({
                          title: COPY.courseDeleteTitle(course.name),
                          body: COPY.courseDeleteBody,
                          confirmLabel: COPY.courseDelete,
                        });
                        if (confirmed) {
                          await runAction(() => deleteCourse.mutateAsync(course.id));
                        }
                      })();
                    }}
                  >
                    {COPY.courseDelete}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </section>
  );
}
