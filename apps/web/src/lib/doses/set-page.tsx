"use client";

import { type CopyKey, t } from "@familia/copy";
import { type DayMedication, EVERY_WEEKDAY, MOST_DOSE_TIMES } from "@familia/domain";
import {
  readRefill,
  readTimes,
  type RefillForm,
  refillFormOf,
  type TimesForm,
  timesFormOf,
} from "@familia/records";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { type FormEvent, type ReactNode, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { useToday } from "@/lib/doses/use-doses";
import { useSave } from "@/lib/doses/use-save";
import { refillInWords, scheduleInWords, weekdayInWords, zoneHere } from "@/lib/doses/words";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findHalfFilled, goToProblem } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";
import { Said } from "@/lib/said";

/** When they take one medication, and when to refill it. It was opened, so it says its name. */
export function SetPage({ id }: { id: string }) {
  const { loaded, failed, load } = useToday();
  const medication = loaded?.medications.find((one) => one.id === id && one.isCurrent);
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <KindHead kind="medications">
        <Heading level={1}>{t("en", "doses.set.title")}</Heading>
        {medication ? (
          <Text className="mt-1 text-lg [overflow-wrap:anywhere]">{medication.name}</Text>
        ) : null}
      </KindHead>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "doses.loadFailed")}
          onRetry={() => void load()}
        />
      ) : null}
      {medication ? (
        <>
          <Times medication={medication} reload={load} />
          <Refill medication={medication} reload={load} />
        </>
      ) : loaded || !failed ? (
        <Text className="mt-6">{t("en", loaded ? "doses.set.gone" : "state.loading")}</Text>
      ) : null}
      <Link href="/records/doses" className="mt-6 inline-flex min-h-11 items-center underline">
        {t("en", "doses.title")}
      </Link>
    </main>
  );
}

type Part = { medication: DayMedication; reload: () => Promise<void> };

function Times({ medication: { id, schedule, lastSchedule }, reload }: Part) {
  const { locale } = useDates();
  const [form, setForm, forget] = useDraft<TimesForm>(
    `doses:${id}`,
    timesFormOf(schedule ?? lastSchedule),
  );
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { busy, said, setSaid, save, area } = useSave(
    `doses:${id}`,
    `/records/doses/${id}`,
    reload,
  );
  const { kind, times, weekdays } = form;

  function set(some: Partial<TimesForm>) {
    setForm({ ...form, ...some });
    setProblem(null);
    setSaid(null);
  }
  function addTime() {
    flushSync(() => set({ times: [...times, ""] }));
    document.getElementById(`time-${times.length}`)?.focus();
  }
  function removeTime(index: number) {
    flushSync(() => set({ times: times.filter((_, i) => i !== index) }));
    document.getElementById("add-time")?.focus();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const read = readTimes(form);
    const found = findHalfFilled(e.currentTarget) ?? ("problem" in read ? read.problem : null);
    flushSync(() => setProblem(found));
    if (found) return goToProblem(found);
    if ("problem" in read) return;
    const sent = { medicationId: id, schedule: read.value, timeZone: zoneHere() };
    if (await save(() => api.setDoseTimes(sent), t("en", "doses.set.saved"))) forget();
  }
  async function onRemove() {
    const sent = { medicationId: id, schedule: null, timeZone: zoneHere() };
    if (await save(() => api.setDoseTimes(sent), t("en", "doses.set.removed"))) forget();
  }

  return (
    <Card className="mt-6">
      <div ref={area}>
        <Heading level={2} className="!text-xl">
          {t("en", "doses.set.when")}
        </Heading>
        {schedule ? (
          <Text className="mt-1 font-medium">{scheduleInWords(locale, schedule)}</Text>
        ) : null}
        <Text emphasis="secondary" className="mt-1 text-sm">
          {t("en", "doses.set.how")}
        </Text>
        {schedule || lastSchedule ? (
          <Text emphasis="secondary" className="mt-1 text-sm">
            {t("en", schedule ? "doses.set.future" : "doses.set.last")}
          </Text>
        ) : null}
        <form noValidate onSubmit={(e) => void onSubmit(e)} className="mt-4">
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <Choices
              name="kind"
              legend="doses.set.kind"
              value={kind}
              options={[
                ["times", "doses.set.kind.times"],
                ["interval", "doses.set.kind.interval"],
                ["as_needed", "doses.set.kind.as_needed"],
              ]}
              onChange={(to) => set({ kind: to })}
              problem={problem}
            />
            {kind === "times" ? (
              <>
                {times.map((time, i) => (
                  // eslint-disable-next-line react/no-array-index-key -- only its place tells it
                  <div key={i} className="flex flex-wrap items-end gap-3">
                    <div className="min-w-0 flex-1 basis-36">
                      <Field
                        id={`time-${i}`}
                        label={t("en", "doses.set.time", { number: i + 1 })}
                        type="time"
                        value={time}
                        onChange={(to) =>
                          set({ times: times.map((one, j) => (j === i ? to : one)) })
                        }
                        problem={problem}
                      />
                    </div>
                    {times.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeTime(i)}
                        aria-label={t("en", "doses.set.removeTime.label", { number: i + 1 })}
                        className={SECOND_BUTTON}
                      >
                        {t("en", "doses.set.removeTime")}
                      </button>
                    ) : null}
                  </div>
                ))}
                {times.length < MOST_DOSE_TIMES ? (
                  <button type="button" id="add-time" onClick={addTime} className={SECOND_BUTTON}>
                    {t("en", "doses.set.addTime")}
                  </button>
                ) : null}
                <Group legend="doses.set.days" problem={problem} ids={["weekday-1"]}>
                  <div className="flex flex-wrap gap-x-6">
                    {EVERY_WEEKDAY.map((weekday) => (
                      <label key={weekday} className="flex min-h-11 items-center gap-3">
                        <input
                          type="checkbox"
                          id={`weekday-${weekday}`}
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
              </>
            ) : null}
            {kind === "interval" ? (
              <>
                <Field
                  id="hours"
                  label={t("en", "doses.set.hours")}
                  hint={t("en", "doses.set.hours.hint")}
                  inputMode="numeric"
                  autoComplete="off"
                  value={form.hours}
                  onChange={(hours) => set({ hours })}
                  problem={problem}
                />
                <Field
                  id="firstDay"
                  label={t("en", "doses.set.firstDay")}
                  type="date"
                  value={form.firstDay}
                  onChange={(firstDay) => set({ firstDay })}
                  problem={problem}
                />
                <Field
                  id="firstTime"
                  label={t("en", "doses.set.firstTime")}
                  type="time"
                  value={form.firstTime}
                  onChange={(firstTime) => set({ firstTime })}
                  problem={problem}
                />
              </>
            ) : null}
            <Buttons
              busy={busy}
              save="doses.set.save"
              remove={schedule ? "doses.set.remove" : null}
              onRemove={() => void onRemove()}
            />
          </fieldset>
        </form>
        {said ? <Said failed={said.failed}>{said.text}</Said> : null}
      </div>
    </Card>
  );
}

function Refill({ medication: { id, refill }, reload }: Part) {
  const { locale } = useDates();
  const [form, setForm, forget] = useDraft<RefillForm>(`refill:${id}`, refillFormOf(refill));
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { busy, said, setSaid, save, area } = useSave(
    `refill:${id}`,
    `/records/doses/${id}`,
    reload,
  );

  function set(some: Partial<RefillForm>) {
    setForm({ ...form, ...some });
    setProblem(null);
    setSaid(null);
  }
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const read = readRefill(form);
    const found = findHalfFilled(e.currentTarget) ?? ("problem" in read ? read.problem : null);
    flushSync(() => setProblem(found));
    if (found) return goToProblem(found);
    if ("problem" in read) return;
    const sent = { medicationId: id, refill: read.value, timeZone: zoneHere() };
    if (await save(() => api.setRefill(sent), t("en", "doses.set.refill.saved"))) forget();
  }
  async function onRemove() {
    const sent = { medicationId: id, refill: null, timeZone: zoneHere() };
    if (await save(() => api.setRefill(sent), t("en", "doses.set.refill.removed"))) forget();
  }

  return (
    <Card className="mt-4">
      <div ref={area}>
        <Heading level={2} className="!text-xl">
          {t("en", "doses.set.refill")}
        </Heading>
        {refill ? <Text className="mt-1 font-medium">{refillInWords(locale, refill)}</Text> : null}
        <Text emphasis="secondary" className="mt-1 text-sm">
          {t("en", "doses.set.refill.about")}
        </Text>
        <form noValidate onSubmit={(e) => void onSubmit(e)} className="mt-4">
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <Choices
              name="refill"
              legend="doses.set.refill.kind"
              value={form.kind}
              options={[
                ["date", "doses.set.refill.kind.date"],
                ["amount", "doses.set.refill.kind.amount"],
              ]}
              onChange={(kind) => set({ kind })}
              problem={problem}
            />
            {form.kind === "date" ? (
              <Field
                id="refillOn"
                label={t("en", "doses.set.refill.on")}
                type="date"
                value={form.on}
                onChange={(on) => set({ on })}
                problem={problem}
              />
            ) : null}
            {form.kind === "amount" ? (
              <>
                <Field
                  id="onHand"
                  label={t("en", "doses.set.refill.onHand")}
                  hint={t("en", "doses.set.refill.onHand.hint")}
                  inputMode="decimal"
                  autoComplete="off"
                  value={form.onHand}
                  onChange={(onHand) => set({ onHand })}
                  problem={problem}
                />
                <Field
                  id="perDose"
                  label={t("en", "doses.set.refill.perDose")}
                  hint={t("en", "doses.set.refill.perDose.hint")}
                  inputMode="decimal"
                  autoComplete="off"
                  value={form.perDose}
                  onChange={(perDose) => set({ perDose })}
                  problem={problem}
                />
              </>
            ) : null}
            <Buttons
              busy={busy}
              save="doses.set.refill.save"
              remove={refill ? "doses.set.refill.remove" : null}
              onRemove={() => void onRemove()}
            />
          </fieldset>
        </form>
        {said ? <Said failed={said.failed}>{said.text}</Said> : null}
      </div>
    </Card>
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

function Buttons({
  busy,
  save,
  remove,
  onRemove,
}: {
  busy: boolean;
  save: CopyKey;
  /** Null if there is nothing to remove. */
  remove: CopyKey | null;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <button type="submit" className={MAIN_BUTTON.replace("mt-2 ", "")}>
        {t("en", busy ? "form.saving" : save)}
      </button>
      {remove ? (
        <button type="button" onClick={onRemove} className={SECOND_BUTTON}>
          {t("en", remove)}
        </button>
      ) : null}
    </div>
  );
}
