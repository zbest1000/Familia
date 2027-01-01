import { t } from "@familia/copy";
import {
  calendarDay,
  dueDateFrom,
  NO_DATE,
  partsOfDate,
  PregnancyBasis,
  pregnancyDateProblem,
  writtenParts,
  type DateParts,
} from "@familia/domain";
import { space } from "@familia/tokens";
import { useRef } from "react";
import { StyleSheet, View } from "react-native";

import { DateField, OneChoice, Text, useForm, wholeDay, whyWrongDate, type Form } from "../../ui";

import { dateDraft } from "./drafts";
import { useDateInWords } from "./words";

import type { PregnancyDates } from "@familia/sdk";

/** `basis` is null until they say which date they know: nothing is chosen for anyone. */
type Values = { basis: PregnancyBasis | null; date: DateParts };

const BASIS = "basis";
const DATE = "date";
/** For the `Fold` that they are in. */
export const DATE_FIELDS = [BASIS, DATE] as const;

/** What is wrong with the date, or null. */
function whyWrong(basis: PregnancyBasis, date: DateParts): string | null {
  if (!writtenParts(date)) return t("en", "pregnancy.date.missing");
  const wrong = whyWrongDate(date, { needsDay: true });
  if (wrong) return wrong;
  const problem = pregnancyDateProblem(basis, wholeDay(date) ?? "", calendarDay(new Date()));
  return problem && t("en", `pregnancy.date.${problem}`);
}

const partsOf = (day: string): DateParts => partsOfDate({ value: day, precision: "day" });

/** The form with the one date from which the weeks are counted. `DateQuestions` are its fields. */
export function useDateForm({
  before = null,
  onSave,
  onSaved,
}: {
  /** The one whose date is changed. Null for a start. */
  before?: ({ id: string } & PregnancyDates) | null;
  /** Gives what to say then. May throw. */
  onSave: (dates: PregnancyDates) => Promise<string>;
  onSaved: (said: string) => void;
}): Form<Values> {
  const said = useRef("");
  return useForm<Values>({
    name: dateDraft(before?.id ?? null),
    start: before
      ? { basis: before.basis, date: partsOf(before.date) }
      : { basis: null, date: NO_DATE },
    check: ({ basis, date }) => {
      if (!basis) return { field: BASIS, message: t("en", "phone.body.basis.missing") };
      const message = whyWrong(basis, date);
      return message ? { field: DATE, message } : null;
    },
    save: async ({ basis, date }) => {
      if (basis) said.current = await onSave({ basis, date: wholeDay(date) ?? "" });
    },
    onSaved: () => onSaved(said.current),
  });
}

/** Which date they know, and then that date. The button is where the page has it. */
export function DateQuestions({
  form,
  before = null,
}: {
  form: Form<Values>;
  /** What is saved, if there is something. */
  before?: PregnancyDates | null;
}) {
  const { day } = useDateInWords();
  const { basis, date } = form.values;
  const whole = basis && !whyWrong(basis, date) ? wholeDay(date) : null;
  return (
    <View style={styles.form}>
      <OneChoice
        name={BASIS}
        label={t("en", "pregnancy.basis")}
        choices={PregnancyBasis.options.map((value) => ({
          value,
          label: t("en", `pregnancy.basis.${value}`),
        }))}
        value={basis}
        needed
        stacked
        disabled={form.busy}
        problem={form.problemOf(BASIS)}
        onChange={(next) => {
          if (!next || next === basis) return;
          // The date was for the other question.
          form.set({ basis: next, date: next === before?.basis ? partsOf(before.date) : NO_DATE });
        }}
      />
      {basis ? (
        <DateField
          name={DATE}
          label={t("en", `pregnancy.date.${basis}`)}
          hint={t("en", "pregnancy.date.doctorsDate")}
          value={date}
          needsDay
          disabled={form.busy}
          problem={form.problemOf(DATE)}
          onChange={(next) => form.set({ date: next })}
        />
      ) : null}
      {/* The due date itself is said in words at its field already. */}
      {whole && basis === "last_period" ? (
        <Text strong accessibilityLiveRegion="polite">
          {t("en", "pregnancy.due", { date: day(dueDateFrom(basis, whole)) })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ form: { gap: space.s5 } });
