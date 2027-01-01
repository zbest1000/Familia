"use client";

import { type CopyKey, t } from "@familia/copy";
import {
  EVERY_WEEKDAY,
  MOST_REMINDER_TIMES,
  OwnReminderKind,
  type Reminder,
  type Reminders,
} from "@familia/domain";
import { Heading, Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { weekdayInWords, zoneHere } from "@/lib/doses/words";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findHalfFilled, goToProblem } from "@/lib/field";
import { useRefocus } from "@/lib/refocus";
import { formOf, readForm, type ReminderForm as Form } from "@/lib/reminders/form";
import { useSend } from "@/lib/reminders/use-send";

type Props = {
  /** The one to change. Null for a new one. */
  saved: Reminder | null;
  onSaved: (all: Reminders) => void;
  onCancel: () => void;
};

export function ReminderForm({ saved, onSaved, onCancel }: Props) {
  const id = `reminder-${saved?.id ?? "new"}`;
  const { locale } = useDates();
  const [form, setForm, forget] = useDraft<Form>(id, formOf(saved));
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { busy, error, setError, send, draftId } = useSend(id);
  const { refocus } = useRefocus<HTMLFormElement>();
  const { times, weekdays } = form;

  function set(some: Partial<Form>) {
    setForm({ ...form, ...some });
    setProblem(null);
  }
  function addTime() {
    flushSync(() => set({ times: [...times, ""] }));
    document.getElementById(`${id}-time-${times.length}`)?.focus();
  }
  function removeTime(index: number) {
    flushSync(() => set({ times: times.filter((_, i) => i !== index) }));
    document.getElementById(`${id}-add-time`)?.focus();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const read = readForm(id, form, saved?.isOn ?? true);
    const found = findHalfFilled(e.currentTarget) ?? ("problem" in read ? read.problem : null);
    flushSync(() => {
      setProblem(found);
      setError(null);
    });
    if (found) return goToProblem(found);
    if ("problem" in read) return;
    const reminder = read.value;
    const opener = document.activeElement;
    const all = await send(
      () =>
        saved
          ? api.changeReminder(saved.id, reminder)
          : api.addReminder({
              draftId: draftId(reminder, { untilSaved: true }),
              timeZone: zoneHere(),
              reminder,
            }),
      forget,
    );
    if (all) onSaved(all);
    else refocus(opener);
  }

  const field = (name: "text" | "minutes" | "from" | "to") => ({
    id: `${id}-${name}`,
    label: t("en", `reminders.form.${name}`),
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    value: form[name],
    onChange: (value: string) => set({ [name]: value }),
    problem,
  });

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
      <Heading level={3} data-focus tabIndex={-1} className="outline-none">
        {t("en", saved ? "reminders.form.change" : "reminders.form.new")}
      </Heading>
      <fieldset
        disabled={busy}
        className="flex min-w-0 flex-col items-start gap-4 [&>*]:max-w-full"
      >
        <Choices
          name={`${id}-kind`}
          legend="reminders.form.kind"
          value={form.kind}
          options={OwnReminderKind.options.map((kind) => [kind, `reminders.kind.${kind}`] as const)}
          onChange={(kind) => set({ kind })}
          problem={problem}
        />
        {form.kind === "own" ? (
          <div className="w-full">
            <Field
              {...field("text")}
              hint={t("en", "reminders.form.text.hint")}
              autoComplete="off"
            />
          </div>
        ) : null}
        <Choices
          name={`${id}-when`}
          legend="reminders.form.when"
          value={form.when}
          options={[
            ["times", "reminders.form.when.times"],
            ["every", "reminders.form.when.every"],
          ]}
          onChange={(when) => set({ when })}
          problem={problem}
        />
        {form.when === "times" ? (
          <>
            {times.map((time, i) => (
              // eslint-disable-next-line react/no-array-index-key -- only its place tells it
              <div key={i} className="flex w-full flex-wrap items-end gap-3">
                <div className="min-w-0 flex-1 basis-36">
                  <Field
                    id={`${id}-time-${i}`}
                    label={t("en", "reminders.form.time", { number: i + 1 })}
                    type="time"
                    value={time}
                    onChange={(to) => set({ times: times.map((one, j) => (j === i ? to : one)) })}
                    problem={problem}
                  />
                </div>
                {times.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removeTime(i)}
                    aria-label={t("en", "reminders.form.removeTime.label", { number: i + 1 })}
                    className={SECOND_BUTTON}
                  >
                    {t("en", "reminders.form.removeTime")}
                  </button>
                ) : null}
              </div>
            ))}
            {times.length < MOST_REMINDER_TIMES ? (
              <button
                type="button"
                id={`${id}-add-time`}
                onClick={addTime}
                className={SECOND_BUTTON}
              >
                {t("en", "reminders.form.addTime")}
              </button>
            ) : null}
          </>
        ) : (
          <div className="flex w-full flex-col gap-4">
            <Field {...field("minutes")} inputMode="numeric" autoComplete="off" />
            <Field {...field("from")} type="time" />
            <Field {...field("to")} type="time" />
          </div>
        )}
        <Group legend="reminders.form.days" problem={problem} ids={[`${id}-day-1`]}>
          <div className="flex flex-wrap gap-x-6">
            {EVERY_WEEKDAY.map((weekday) => (
              <label key={weekday} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  id={`${id}-day-${weekday}`}
                  className="h-5 w-5 shrink-0"
                  checked={weekdays.includes(weekday)}
                  onChange={(e) =>
                    set({
                      weekdays: EVERY_WEEKDAY.filter((one) =>
                        one === weekday ? e.target.checked : weekdays.includes(one),
                      ),
                    })
                  }
                />
                {weekdayInWords(locale, weekday)}
              </label>
            ))}
          </div>
        </Group>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0"
            checked={form.byEmail}
            onChange={(e) => set({ byEmail: e.target.checked })}
          />
          {t("en", "reminders.form.email")}
        </label>
      </fieldset>
      {error && !problem ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {error}
        </Text>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <button type="submit" disabled={busy} className={MAIN_BUTTON}>
          {t("en", busy ? "form.saving" : "action.save")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            forget();
            onCancel();
          }}
          className={SECOND_BUTTON}
        >
          {t("en", "action.cancel")}
        </button>
      </div>
    </form>
  );
}

/** Several boxes with one question. `ids`: the ones that a problem of the group is about. */
function Group({
  legend,
  problem,
  ids,
  children,
}: {
  legend: CopyKey;
  problem: FieldProblem | null;
  ids: string[];
  children: ReactNode;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-medium">{t("en", legend)}</legend>
      {children}
      {problem && ids.includes(problem.id) ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {problem.message}
        </Text>
      ) : null}
    </fieldset>
  );
}

function Choices<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
  problem,
}: {
  name: string;
  legend: CopyKey;
  value: T | "";
  options: (readonly [T, CopyKey])[];
  onChange: (value: T) => void;
  problem: FieldProblem | null;
}) {
  const idOf = (option: T) => `${name}-${option}`;
  return (
    <Group legend={legend} problem={problem} ids={options.map(([option]) => idOf(option))}>
      {options.map(([option, text]) => (
        <label key={option} className="flex min-h-11 items-center gap-3">
          <input
            type="radio"
            name={name}
            id={idOf(option)}
            className="h-5 w-5 shrink-0"
            checked={value === option}
            onChange={() => onChange(option)}
          />
          {t("en", text)}
        </label>
      ))}
    </Group>
  );
}
