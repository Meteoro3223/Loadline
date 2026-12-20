import { useState } from "react";
import { createCourseSchema, DEFAULT_COURSE_COLOR, updateCourseSchema } from "@loadline/shared";
import type { CourseDto } from "@loadline/shared";
import { ApiClientError } from "../api/client.js";
import type { CreateCourseRequest, UpdateCourseRequest } from "../api/client.js";
import { COPY } from "../copy.js";
import {
  Field,
  fieldErrorProps,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./ui.js";

interface CourseFormProps {
  course: CourseDto | null; // null creates a new course
  isSaving: boolean;
  onSubmit: (input: CreateCourseRequest | UpdateCourseRequest) => Promise<void>;
  onCancel: () => void;
}

type CourseFormErrors = Partial<Record<"name" | "code" | "color", string>>;

const FIELD_MESSAGES: Record<string, string> = {
  name: COPY.courseNameError,
  code: COPY.courseCodeError,
  color: COPY.courseColorError,
};

export function CourseForm({
  course,
  isSaving,
  onSubmit,
  onCancel,
}: CourseFormProps): React.JSX.Element {
  const [name, setName] = useState(course?.name ?? "");
  const [code, setCode] = useState(course?.code ?? "");
  const [color, setColor] = useState(course?.color ?? DEFAULT_COURSE_COLOR);
  const [errors, setErrors] = useState<CourseFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const payload = { name, code: code.trim() === "" ? null : code, color };
    const schema = course === null ? createCourseSchema : updateCourseSchema;
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      const next: CourseFormErrors = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "") as keyof CourseFormErrors;
        if (FIELD_MESSAGES[key] !== undefined && next[key] === undefined) {
          next[key] = FIELD_MESSAGES[key];
        }
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setServerError(null);
    try {
      await onSubmit(parsed.data);
    } catch (error) {
      setServerError(
        error instanceof ApiClientError
          ? `${COPY.formServerError} (${error.message})`
          : COPY.actionError,
      );
    }
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="mb-5 rounded-xl border border-line bg-surface p-5"
      aria-label={course === null ? COPY.courseFormCreateTitle : COPY.courseFormEditTitle}
    >
      <h2 className="mb-4 text-lg font-bold tracking-tight text-ink">
        {course === null ? COPY.courseFormCreateTitle : COPY.courseFormEditTitle}
      </h2>
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem_7rem]">
        <Field id="course-name" label={COPY.courseNameLabel} error={errors.name}>
          <input
            id="course-name"
            className={inputClass}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            {...fieldErrorProps("course-name", errors.name)}
          />
        </Field>
        <Field id="course-code" label={COPY.courseCodeLabel} error={errors.code}>
          <input
            id="course-code"
            className={inputClass}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            {...fieldErrorProps("course-code", errors.code)}
          />
        </Field>
        <Field id="course-color" label={COPY.courseColorLabel} error={errors.color}>
          <input
            id="course-color"
            type="color"
            className="h-10 w-full cursor-pointer rounded-lg border border-chip-line bg-surface p-1 focus:border-accent focus:outline-2 focus:outline-offset-0 focus:outline-accent"
            value={color}
            onChange={(event) => setColor(event.target.value)}
            {...fieldErrorProps("course-color", errors.color)}
          />
        </Field>
      </div>
      {serverError !== null && (
        <p role="alert" className="mt-4 rounded-lg bg-danger-surface px-3 py-2 text-sm text-danger">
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
