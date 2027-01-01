import { t } from "@familia/copy";
import {
  EVERY_WEEKDAY,
  MOST_REMINDER_TIMES,
  MOST_REMINDERS,
  OwnReminderKind,
  type Reminder,
} from "@familia/domain";
import { isNotFound, mayHaveWorked, reminderProblem } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useMemo } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { keepTime } from "../../lib/one-line";
import {
  readValues,
  saysTheSame,
  timeToShow,
  typedClock,
  valuesOf,
  type ReminderValues,
} from "../../lib/reminders/form";
import { turnedOn } from "../../lib/reminders/keep";
import { zoneHere } from "../../lib/reminders/phone";
import { clockInWords, weekdayInWords } from "../../lib/reminders/words";
import { sayNext } from "../../lib/say-next";
import { useLocale } from "../../lib/signed-in";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Empty,
  ManyChoices,
  OneChoice,
  SavedAlready,
  SaveFoot,
  Screen,
  TextField,
  useForm,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { AskQuietly } from "../me/care-parts";

import type { ScreenProps } from "../../features/types";

/** A new reminder, or with an `id` the one to change. */
export function ReminderFormScreen({ route }: ScreenProps<{ id?: string }>) {
  const id = route.params?.id;
  return id ? <Change key={id} id={id} /> : <Form saved={null} />;
}

function Change({ id }: { id: string }) {
  const loaded = useLoad(() => api.getReminders(zoneHere()), t("en", "reminders.loadFailed"));
  const saved = loaded.data?.reminders.find((one) => one.id === id && one.schedule !== null);
  if (saved) return <Form saved={saved} />;
  return (
    <Screen head="compact">
      <WhenLoaded of={loaded}>{() => <Empty text={t("en", "reminders.gone")} />}</WhenLoaded>
    </Screen>
  );
}

async function explain(err: unknown): Promise<string> {
  const code = await reminderProblem(err);
  if (code === "too_many") return t("en", "reminders.tooMany", { most: MOST_REMINDERS });
  if (code) return t("en", "reminders.already");
  if (isNotFound(err)) return t("en", "reminders.gone");
  const says = { failed: t("en", "reminders.failed"), unsure: t("en", "reminders.unsure") };
  return whyNotSurelySaved(err, says);
}

function Form({ saved }: { saved: Reminder | null }) {
  const locale = useLocale();
  const go = useGo();
  const start = useMemo(() => valuesOf(locale, saved), [locale, saved]);
  const form = useForm<ReminderValues>({
    name: `reminder:${saved?.id ?? "new"}`,
    start,
    check: (values) => {
      const read = readValues(locale, values);
      return "wrong" in read ? read.wrong : null;
    },
    save: async (values, { draftId }) => {
      const read = readValues(locale, values);
      if ("wrong" in read) return;
      // The email is switched on the website, and stays as it is.
      const { isOn = true, byEmail = false } = saved ?? {};
      const reminder = { ...read.value, isOn, byEmail };
      if (saved) await api.changeReminder(saved.id, reminder);
      else await api.addReminder({ draftId, timeZone: zoneHere(), reminder });
      if (isOn) void turnedOn();
    },
    explain,
    onSaved: () => {
      sayNext(t("en", "reminders.saved"));
      go.back();
    },
  });
  const { values, set, busy, problemOf } = form;
  const { kind, text, when, times, minutes, from, to, weekdays } = values;
  // The page goes to the first time that is wrong.
  const wrongAt = times.findIndex((time) => typedClock(time) === null);

  return (
    <Screen head="compact" foot={<SaveFoot form={form} label={t("en", "action.save")} />}>
      <SavedAlready form={form} />
      <OneChoice
        name="kind"
        label={t("en", "reminders.form.kind")}
        choices={OwnReminderKind.options.map((value) => ({
          value,
          label: t("en", `reminders.kind.${value}`),
        }))}
        value={kind}
        onChange={(value) => set({ kind: value ?? null })}
        problem={problemOf("kind")}
        disabled={busy}
      />
      {kind === "own" ? (
        <TextField
          name="text"
          label={t("en", "reminders.form.text")}
          hint={t("en", "reminders.phone.text.hint")}
          value={text}
          onChange={(value) => set({ text: value })}
          problem={problemOf("text")}
          autoComplete="off"
          disabled={busy}
        />
      ) : null}
      <OneChoice
        needed
        label={t("en", "reminders.form.when")}
        choices={[
          { value: "times" as const, label: t("en", "reminders.form.when.times") },
          { value: "every" as const, label: t("en", "phone.care.when.every") },
        ]}
        value={when}
        onChange={(value) => set({ when: value ?? when })}
        disabled={busy}
      />
      {when === "times" ? (
        <>
          {times.map((time, at) => (
            <View key={at} style={{ gap: space.s1 }}>
              <TimeField
                {...(at === Math.max(wrongAt, 0) && { name: "times" })}
                label={
                  times.length > 1
                    ? t("en", "reminders.form.time", { number: at + 1 })
                    : t("en", "phone.care.time")
                }
                value={time}
                onChange={(value) =>
                  set({ times: form.now().times.map((one, i) => (i === at ? value : one)) })
                }
                problem={typedClock(time) === null ? problemOf("times") : null}
                disabled={busy}
              />
              {times.length > 1 ? (
                <Button
                  look="quiet"
                  label={t("en", "reminders.form.removeTime")}
                  accessibilityLabel={t("en", "reminders.form.removeTime.label", {
                    number: at + 1,
                  })}
                  disabled={busy}
                  onPress={() => set({ times: form.now().times.filter((_, i) => i !== at) })}
                />
              ) : null}
            </View>
          ))}
          {times.length < MOST_REMINDER_TIMES ? (
            <Button
              look="quiet"
              label={t("en", "reminders.form.addTime")}
              disabled={busy}
              onPress={() => set({ times: [...form.now().times, ""] })}
            />
          ) : null}
        </>
      ) : (
        <>
          <TextField
            name="minutes"
            label={t("en", "reminders.form.minutes")}
            value={minutes}
            onChange={(value) => set({ minutes: value })}
            problem={problemOf("minutes")}
            inputMode="numeric"
            keyboardType="number-pad"
            maxLength={4}
            disabled={busy}
          />
          <TimeField
            name="from"
            label={t("en", "reminders.form.from")}
            value={from}
            onChange={(value) => set({ from: value })}
            problem={problemOf("from")}
            disabled={busy}
          />
          <TimeField
            name="to"
            label={t("en", "reminders.form.to")}
            value={to}
            onChange={(value) => set({ to: value })}
            problem={problemOf("to")}
            disabled={busy}
          />
        </>
      )}
      <ManyChoices
        name="weekdays"
        label={t("en", "reminders.form.days")}
        choices={EVERY_WEEKDAY.map((value) => ({ value, label: weekdayInWords(locale, value) }))}
        values={weekdays}
        onChange={(days) => set({ weekdays: EVERY_WEEKDAY.filter((day) => days.includes(day)) })}
        problem={problemOf("weekdays")}
        disabled={busy}
      />
      {saved ? (
        <Delete
          saved={saved}
          disabled={busy}
          onDeleted={() => {
            form.discard();
            sayNext(t("en", "reminders.deleted"));
            go.back();
          }}
        />
      ) : null}
    </Screen>
  );
}

function Delete({
  saved: { id },
  disabled,
  onDeleted,
}: {
  saved: Reminder;
  disabled: boolean;
  onDeleted: () => void;
}) {
  const go = useGo();
  return (
    <AskQuietly
      open={t("en", "reminders.delete")}
      label={t("en", "reminders.delete")}
      title={t("en", "reminders.delete.title")}
      text={t("en", "phone.care.reminder.delete")}
      yes={t("en", "reminders.delete")}
      no={t("en", "reminders.delete.no")}
      disabled={disabled}
      why={(err) =>
        whyNotSurelySaved(err, {
          failed: t("en", "health.relatives.removeFailed"),
          unsure: t("en", "health.relatives.removeUnsure"),
        })
      }
      again={(err) =>
        mayHaveWorked(err) ? { label: t("en", "record.lookAgain"), onPress: go.back } : undefined
      }
      onYes={async () => {
        try {
          await api.deleteReminder(id);
        } catch (err) {
          // It was deleted before, here or on another device.
          if (!isNotFound(err)) throw err;
        }
        onDeleted();
      }}
    />
  );
}

/**
 * A typed time. It says how it was understood, as 8:00 is not in the evening, unless that is what
 * they typed. Then the example stays there, so that nothing moves.
 */
function TimeField({
  value,
  problem,
  ...field
}: {
  /** As in `check` of the form. */
  name?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  problem: string | null;
  disabled: boolean;
}) {
  const locale = useLocale();
  const known = typedClock(value);
  const time = known && clockInWords(locale, known);
  const said =
    time && !saysTheSame(value, time) ? t("en", "reminders.phone.time.said", { time }) : null;
  return (
    <TextField
      {...field}
      value={value}
      hint={said ?? t("en", "phone.care.time.hint", { time: keepTime(timeToShow(locale)) })}
      problem={problem}
      autoCapitalize="characters"
      autoComplete="off"
      autoCorrect={false}
      maxLength={12}
    />
  );
}
