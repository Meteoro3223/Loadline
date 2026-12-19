import { useState } from "react";
import type { AvailabilityDto } from "@loadline/shared";
import { useAvailability, useUpdateAvailability } from "../api/hooks.js";
import {
  fieldErrorProps,
  inputClass,
  PageHeader,
  primaryButtonClass,
  QueryState,
  secondaryButtonClass,
} from "../components/ui.js";
import { COPY, WEEKDAY_LABELS } from "../copy.js";
import {
  applyMondayToWeekdays,
  availabilityToForm,
  buildAvailabilityPayload,
  defaultAvailabilityForm,
  isAvailabilityDirty,
  weeklyTotalMinutes,
} from "../lib/availability-form.js";
import type {
  AvailabilityFormValue,
  DayErrorCode,
  DayErrors,
  Weekday,
} from "../lib/availability-form.js";
import { formatDuration } from "../lib/format.js";

// Availability screen: weekly capacity per weekday, in hours + minutes.
// This is the capacity the Today ranking divides by, so saving invalidates
// the ranking through the mutation hook.

const DAY_ERROR_COPY: Record<DayErrorCode, string> = {
  invalid: COPY.availabilityDayInvalid,
  minutesRange: COPY.availabilityDayMinutesRange,
  dayTooLong: COPY.availabilityDayTooLong,
};

export function AvailabilityPage(): React.JSX.Element {
  const availability = useAvailability();

  return (
    <section>
      <PageHeader title={COPY.availabilityTitle} subtitle={COPY.availabilitySubtitle} />
      <QueryState
        isPending={availability.isPending}
        isError={availability.isError}
        loadingText={COPY.availabilityLoading}
        errorText={COPY.availabilityError}
        onRetry={() => void availability.refetch()}
      >
        {availability.data !== undefined && <AvailabilityEditor loaded={availability.data} />}
      </QueryState>
    </section>
  );
}

function AvailabilityEditor({ loaded }: { loaded: AvailabilityDto }): React.JSX.Element {
  const [form, setForm] = useState<AvailabilityFormValue>(() => availabilityToForm(loaded.days));
  const [errors, setErrors] = useState<DayErrors>({});
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const updateAvailability = useUpdateAvailability();

  const dirty = isAvailabilityDirty(form, loaded.days);
  const weeklyTotal = weeklyTotalMinutes(form);
  const isSaving = updateAvailability.isPending;

  function editDay(weekday: Weekday, field: "hours" | "minutes", value: string): void {
    setForm((current) =>
      current.map((day) => (day.weekday === weekday ? { ...day, [field]: value } : day)),
    );
    setErrors((current) => ({ ...current, [weekday]: undefined }));
    setSaved(false);
    setSaveError(false);
  }

  function replaceForm(next: AvailabilityFormValue): void {
    setForm(next);
    setErrors({});
    setSaved(false);
    setSaveError(false);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const result = buildAvailabilityPayload(form);
    if (!result.ok) {
      setErrors(result.errors);
      setSaved(false);
      return;
    }
    setErrors({});
    setSaveError(false);
    try {
      await updateAvailability.mutateAsync(result.payload);
      setSaved(true);
    } catch {
      setSaveError(true);
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate>
      <p className="mb-4 text-sm text-slate-600">{COPY.availabilityDefaultsNote}</p>

      <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {form.map((day) => {
          const errorCode = errors[day.weekday];
          const error = errorCode === undefined ? undefined : DAY_ERROR_COPY[errorCode];
          const dayName = WEEKDAY_LABELS[day.weekday];
          const errorId = `availability-${day.weekday}-error`;
          return (
            <li key={day.weekday} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="w-24 text-sm font-medium text-slate-800">{dayName}</span>
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={24}
                    step={1}
                    value={day.hours}
                    aria-label={COPY.availabilityDayHours(dayName)}
                    {...fieldErrorProps(`availability-${day.weekday}`, error)}
                    onChange={(event) => editDay(day.weekday, "hours", event.target.value)}
                    className={`${inputClass} w-20`}
                  />
                  {COPY.availabilityHoursLabel}
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={59}
                    step={1}
                    value={day.minutes}
                    aria-label={COPY.availabilityDayMinutes(dayName)}
                    {...fieldErrorProps(`availability-${day.weekday}`, error)}
                    onChange={(event) => editDay(day.weekday, "minutes", event.target.value)}
                    className={`${inputClass} w-20`}
                  />
                  {COPY.availabilityMinutesLabel}
                </label>
              </div>
              {error !== undefined && (
                <p id={errorId} role="alert" className="mt-1 text-sm text-red-700">
                  {error}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <p aria-live="polite" className="mt-4 text-sm text-slate-700">
        <span className="font-medium">{COPY.availabilityWeeklyTotal}: </span>
        {weeklyTotal === null ? "—" : formatDuration(weeklyTotal)}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={secondaryButtonClass}
          disabled={isSaving}
          onClick={() => replaceForm(applyMondayToWeekdays(form))}
        >
          {COPY.availabilityApplyMonday}
        </button>
        <button
          type="button"
          className={secondaryButtonClass}
          disabled={isSaving}
          onClick={() => replaceForm(defaultAvailabilityForm())}
        >
          {COPY.availabilityResetDefaults}
        </button>
        {dirty && (
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={isSaving}
            onClick={() => replaceForm(availabilityToForm(loaded.days))}
          >
            {COPY.availabilityUndo}
          </button>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="submit" className={primaryButtonClass} disabled={isSaving || !dirty}>
          {isSaving ? COPY.availabilitySaving : COPY.availabilitySave}
        </button>
        {saved && !dirty && (
          <p role="status" className="rounded-lg bg-green-100 px-3 py-2 text-sm text-green-900">
            {COPY.availabilitySaved}
          </p>
        )}
        {saveError && (
          <p role="alert" className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-900">
            {COPY.availabilitySaveError}
          </p>
        )}
      </div>
    </form>
  );
}
