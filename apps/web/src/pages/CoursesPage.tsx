import { useState } from "react";
import type { CourseDto } from "@loadline/shared";
import type { CreateCourseRequest, UpdateCourseRequest } from "../api/client.js";
import { useCourses, useCreateCourse, useDeleteCourse, useUpdateCourse } from "../api/hooks.js";
import { CourseForm } from "../components/CourseForm.js";
import {
  dangerButtonClass,
  PageHeader,
  primaryButtonClass,
  QueryState,
  secondaryButtonClass,
} from "../components/ui.js";
import { COPY } from "../copy.js";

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

      <label className="mb-4 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          className="h-4 w-4 accent-[#0e9594]"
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
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">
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
          <div className="rounded-2xl bg-white p-6 text-center shadow">
            <p className="text-sm text-slate-600">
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
                className="rounded-2xl bg-white p-4 shadow"
                style={{ borderLeft: `6px solid ${course.color}` }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: course.color }}
                  />
                  <h2 className="font-semibold text-[#0a2a5e]">{course.name}</h2>
                  {course.code !== null && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                      {course.code}
                    </span>
                  )}
                  {course.archivedAt !== null && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                      {COPY.courseArchivedBadge}
                    </span>
                  )}
                </div>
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
                      if (window.confirm(COPY.courseDeleteConfirm(course.name))) {
                        void runAction(() => deleteCourse.mutateAsync(course.id));
                      }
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
