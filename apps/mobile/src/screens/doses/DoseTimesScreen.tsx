import { t } from "@familia/copy";
import { EVERY_WEEKDAY, MOST_DOSE_TIMES, type DayMedication } from "@familia/domain";
import { useMemo } from "react";

import { api } from "../../lib/api";
import { readTimesValues, timesValuesOf, type TimesValues } from "../../lib/doses/form";
import { weekdayInWords } from "../../lib/reminders/words";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import {
  DateField,
  ManyChoices,
  OneChoice,
  Row,
  Rows,
  SaveFoot,
  Screen,
  Text,
  TextField,
  useForm,
} from "../../ui";
import { TypedTime, TypedTimes } from "../reminders/TypedTimes";

import { explainDoses, OfMedication, RemoveSet, useDone, WhatIsSet } from "./form-parts";
import { refillInWords, scheduleInWords, zoneHere } from "./words";

import type { ScreenProps } from "../../features/types";

/** When they take one medication, and the way to its refill. */
export const DoseTimesScreen = ({
  route: {
    params: { id },
  },
}: ScreenProps<{ id: string }>) => (
  <OfMedication key={id} id={id}>
    {(medication) => <Times medication={medication} />}
  </OfMedication>
);

const KINDS = ["times", "interval", "as_needed"] as const;

function Times({ medication }: { medication: DayMedication }) {
  const locale = useLocale();
  const go = useGo();
  const done = useDone();
  const { id, schedule, lastSchedule, refill } = medication;
  const last = schedule ?? lastSchedule;
  const start = useMemo(() => timesValuesOf(locale, last), [locale, last]);
  const form = useForm<TimesValues>({
    name: `doses:${id}`,
    start,
    check: (values) => {
      const read = readTimesValues(locale, values);
      return "wrong" in read ? read.wrong : null;
    },
    save: async (values) => {
      const read = readTimesValues(locale, values);
      if ("wrong" in read) return;
      await api.setDoseTimes({ medicationId: id, schedule: read.value, timeZone: zoneHere() });
    },
    explain: explainDoses,
    onSaved: () => done("doses.set.saved"),
  });
  const { values, set, busy, problemOf } = form;
  const { kind, times, weekdays } = values;
  return (
    <Screen head="compact" foot={<SaveFoot form={form} label={t("en", "doses.set.save")} />}>
      <WhatIsSet medication={medication} set={schedule && scheduleInWords(locale, schedule)} />
      <Text variant="bodySmall" emphasis="secondary">
        {[
          t("en", "doses.set.how"),
          last && t("en", schedule ? "doses.set.future" : "doses.set.last"),
        ]
          .filter(Boolean)
          .join(" ")}
      </Text>
      <OneChoice
        needed
        name="kind"
        label={t("en", "doses.set.when")}
        choices={KINDS.map((value) => ({ value, label: t("en", `doses.set.kind.${value}`) }))}
        value={kind}
        onChange={(value) => set({ kind: value ?? kind })}
        problem={problemOf("kind")}
        disabled={busy}
      />
      {kind === "times" ? (
        <>
          <TypedTimes
            times={times}
            now={() => form.now().times}
            onChange={(next) => set({ times: next })}
            most={MOST_DOSE_TIMES}
            problem={problemOf("times")}
            disabled={busy}
          />
          <ManyChoices
            name="weekdays"
            label={t("en", "doses.set.days")}
            choices={EVERY_WEEKDAY.map((value) => ({
              value,
              label: weekdayInWords(locale, value),
            }))}
            values={weekdays}
            onChange={(days) =>
              set({ weekdays: EVERY_WEEKDAY.filter((day) => days.includes(day)) })
            }
            problem={problemOf("weekdays")}
            disabled={busy}
          />
        </>
      ) : null}
      {kind === "interval" ? (
        <>
          <TextField
            name="hours"
            label={t("en", "doses.set.hours")}
            hint={t("en", "doses.set.hours.hint")}
            value={values.hours}
            onChange={(hours) => set({ hours })}
            problem={problemOf("hours")}
            inputMode="numeric"
            keyboardType="number-pad"
            autoComplete="off"
            maxLength={3}
            disabled={busy}
          />
          <DateField
            needsDay
            quick
            name="firstDay"
            label={t("en", "doses.set.firstDay")}
            value={values.firstDay}
            onChange={(firstDay) => set({ firstDay })}
            problem={problemOf("firstDay")}
            disabled={busy}
          />
          <TypedTime
            name="firstTime"
            label={t("en", "doses.set.firstTime")}
            value={values.firstTime}
            onChange={(firstTime) => set({ firstTime })}
            problem={problemOf("firstTime")}
            disabled={busy}
          />
        </>
      ) : null}
      <Rows>
        <Row
          title={t("en", "phone.doses.refill")}
          note={refill ? refillInWords(locale, refill) : t("en", "phone.doses.refill.none")}
          onPress={() => go.to("DoseRefill", { id })}
        />
      </Rows>
      {schedule ? (
        <RemoveSet
          label="doses.set.remove"
          title="phone.doses.remove.title"
          text="phone.doses.remove.does"
          disabled={busy}
          onYes={async () => {
            await api.setDoseTimes({ medicationId: id, schedule: null, timeZone: zoneHere() });
            form.discard();
            done("doses.set.removed");
          }}
        />
      ) : null}
    </Screen>
  );
}
