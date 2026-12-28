"use client";

import { t } from "@familia/copy";
import { calendarDay, dueDateFrom, PregnancyBasis, pregnancyDateProblem } from "@familia/domain";
import { Text } from "@familia/ui-web";
import { type FormEvent, useState } from "react";

import { MAIN_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findHalfFilled, goToProblem } from "@/lib/field";
import { whyNotSaved } from "@/lib/why-failed";

import { dateDraft } from "./drafts";
import { noonOf } from "./words";

import type { PregnancyDates } from "@familia/sdk";

const DATE = "weeks-date";

const problemOf = ({ basis, date }: PregnancyDates) =>
  date ? pregnancyDateProblem(basis, date, calendarDay(new Date())) : "missing";

/** The one date from which the weeks are counted. */
export function DateForm({
  before = { basis: "due_date", date: "" },
  submit,
  onSave,
}: {
  before?: PregnancyDates;
  submit: string;
  /** May throw. */
  onSave: (dates: PregnancyDates) => Promise<void>;
}) {
  const { day } = useDates();
  const [dates, setDates, forget] = useDraft(dateDraft(before.date), before);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const wrong = problemOf(dates);
    const found =
      findHalfFilled(e.currentTarget) ??
      (wrong && { id: DATE, message: t("en", `pregnancy.date.${wrong}`) });
    setProblem(found);
    if (found) return goToProblem(found);
    setBusy(true);
    try {
      await onSave(dates);
      forget();
    } catch (err) {
      setError(whyNotSaved(err, t("en", "checkin.failed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="mt-4 flex flex-col gap-4">
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        <fieldset className="min-w-0">
          <legend className="text-sm font-medium">{t("en", "pregnancy.basis")}</legend>
          {PregnancyBasis.options.map((basis) => (
            <label key={basis} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name="basis"
                className="h-5 w-5 shrink-0"
                checked={dates.basis === basis}
                onChange={() => {
                  setProblem(null);
                  // The date was for the other question.
                  setDates({ basis, date: basis === before.basis ? before.date : "" });
                }}
              />
              {t("en", `pregnancy.basis.${basis}`)}
            </label>
          ))}
        </fieldset>
        <div>
          <Field
            // Another date, so also what the browser holds of a half typed one is gone.
            key={dates.basis}
            id={DATE}
            label={t("en", `pregnancy.date.${dates.basis}`)}
            type="date"
            hint={t("en", "pregnancy.date.doctorsDate")}
            value={dates.date}
            onChange={(date) => setDates({ ...dates, date })}
            problem={problem}
          />
          {/* Always there, so that a screen reader says what comes into it. */}
          <Text role="status" className="mt-1 text-sm">
            {problemOf(dates)
              ? null
              : t("en", "pregnancy.due", {
                  date: day(noonOf(dueDateFrom(dates.basis, dates.date))),
                })}
          </Text>
        </div>
      </fieldset>
      {error ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {error}
        </Text>
      ) : null}
      <div>
        <button type="submit" disabled={busy} className={MAIN_BUTTON}>
          {submit}
        </button>
      </div>
    </form>
  );
}
