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

import {
  Button,
  DateField,
  OneChoice,
  Problem,
  SaveButton,
  Text,
  useForm,
  wholeDay,
  whyWrongDate,
  type Form,
} from "../../ui";
import { useSave } from "../cycle/parts/use-save";

import { dateDraft } from "./drafts";
import { useDateInWords } from "./words";

import type { PregnancyDates } from "@familia/sdk";

type Values = { basis: PregnancyBasis; date: DateParts };

/** What is wrong with the date, or null. */
function whyWrong({ basis, date }: Values): string | null {
  if (!writtenParts(date)) return t("en", "pregnancy.date.missing");
  const wrong = whyWrongDate(date, { needsDay: true });
  if (wrong) return wrong;
  const problem = pregnancyDateProblem(basis, wholeDay(date) ?? "", calendarDay(new Date()));
  return problem && t("en", `pregnancy.date.${problem}`);
}

const partsOf = (day: string): DateParts => partsOfDate({ value: day, precision: "day" });

/** The one date from which the weeks are counted. */
export function DateForm({
  before = null,
  submit,
  onSave,
  onSaved,
}: {
  /** The one whose date is changed. Null for a start. */
  before?: ({ id: string } & PregnancyDates) | null;
  submit: string;
  /** Gives what to say then. May throw. */
  onSave: (dates: PregnancyDates) => Promise<string>;
  onSaved: (said: string) => void;
}) {
  const { day } = useDateInWords();
  const start: Values = before
    ? { basis: before.basis, date: partsOf(before.date) }
    : { basis: "due_date", date: NO_DATE };
  const said = useRef("");
  const form = useForm<Values>({
    name: dateDraft(before?.id ?? null),
    start,
    check: (values) => {
      const message = whyWrong(values);
      return message ? { field: "date", message } : null;
    },
    save: async ({ basis, date }) => {
      said.current = await onSave({ basis, date: wholeDay(date) ?? "" });
    },
    onSaved: () => onSaved(said.current),
  });
  const { basis, date } = form.values;
  const whole = whyWrong(form.values) ? null : wholeDay(date);
  return (
    <View style={styles.form}>
      <OneChoice
        label={t("en", "pregnancy.basis")}
        choices={PregnancyBasis.options.map((value) => ({
          value,
          label: t("en", `pregnancy.basis.${value}`),
        }))}
        value={basis}
        needed
        disabled={form.busy}
        onChange={(next) => {
          if (!next || next === basis) return;
          // The date was for the other question.
          form.set({ basis: next, date: next === start.basis ? start.date : NO_DATE });
        }}
      />
      <DateField
        name="date"
        label={t("en", `pregnancy.date.${basis}`)}
        hint={t("en", "pregnancy.date.doctorsDate")}
        value={date}
        needsDay
        disabled={form.busy}
        problem={form.problemOf("date")}
        onChange={(next) => form.set({ date: next })}
      />
      {/* The due date itself is said in words at its field already. */}
      {whole && basis === "last_period" ? (
        <Text strong accessibilityLiveRegion="polite">
          {t("en", "pregnancy.due", { date: day(dueDateFrom(basis, whole)) })}
        </Text>
      ) : null}
      {before ? (
        <SaveChange form={form} label={submit} />
      ) : (
        <SaveButton form={form} label={submit} />
      )}
    </View>
  );
}

/** Not dark: the page that a date is changed on has its main button already. */
function SaveChange({ form, label }: { form: Form<Values>; label: string }) {
  const { save } = useSave(form);
  return (
    <>
      <Problem text={form.problem} />
      <Button look="second" label={label} busy={form.busy} onPress={() => void save()} />
    </>
  );
}

const styles = StyleSheet.create({ form: { gap: space.s5 } });
