"use client";

// The three forms about checkups: when one was done, what the person's doctor told them about
// the next one, and one that they add.

import { type CopyKey, t } from "@familia/copy";
import {
  CHECKUP_NAME_LIMIT,
  type Checkup,
  type Checkups,
  type CheckupTest,
  MOST_INTERVAL_MONTHS,
} from "@familia/domain";
import { Heading, Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useSend } from "@/lib/checkups/use-send";
import { useDraft } from "@/lib/drafts";
import {
  Field,
  type FieldProblem,
  findHalfFilled,
  findProblem,
  goToProblem,
  Labelled,
} from "@/lib/field";
import {
  type DateParts,
  NO_DATE,
  problemOfParts,
  todayHere,
  toPartialDate,
} from "@/lib/records/dates";
import { PartialDate } from "@/lib/records/partial-date";
import { useRefocus } from "@/lib/refocus";

type FormProps = {
  onSaved: (checkups: Checkups) => void;
  onCancel: () => void;
};

/**
 * What the three have in common: the title, the buttons, and what is wrong. `check` gives the
 * first problem, and `request` sends the form.
 */
function CheckupForm({
  title,
  hint,
  sending,
  check,
  problem,
  setProblem,
  request,
  forget,
  onSaved,
  onCancel,
  children,
}: FormProps & {
  title: CopyKey;
  hint?: CopyKey;
  sending: ReturnType<typeof useSend>;
  check: (form: HTMLFormElement) => FieldProblem | null;
  problem: FieldProblem | null;
  setProblem: (problem: FieldProblem | null) => void;
  request: () => Promise<Checkups>;
  forget: () => void;
  children: ReactNode;
}) {
  const { busy, error, setError, send } = sending;
  const { refocus } = useRefocus<HTMLFormElement>();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found = findHalfFilled(e.currentTarget) ?? check(e.currentTarget);
    flushSync(() => {
      setProblem(found);
      setError(null);
    });
    if (found) return goToProblem(found);
    const opener = document.activeElement;
    const checkups = await send(request, forget);
    if (checkups) onSaved(checkups);
    else refocus(opener);
  }

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="mt-4 flex flex-col gap-4">
      <div>
        <Heading level={3} data-focus tabIndex={-1} className="!text-base outline-none">
          {t("en", title)}
        </Heading>
        {hint ? (
          <Text emphasis="secondary" className="text-sm">
            {t("en", hint)}
          </Text>
        ) : null}
      </div>
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        {children}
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

/** The days of a calendar field that are over. What was saved before may stay. */
const isOver = (day: string, saved: string | null) =>
  day !== "" && day !== saved && day < todayHere();

type Done = { on: DateParts; test: CheckupTest | ""; nextOn: string };
const NOT_DONE: Done = { on: NO_DATE, test: "", nextOn: "" };

export function DoneForm({ checkup, ...props }: FormProps & { checkup: Checkup }) {
  const key = `checkup:done:${checkup.id}`;
  const [form, setForm, forget] = useDraft<Done>(key, NOT_DONE);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const sending = useSend(key);
  const id = `done-${checkup.id}`;
  const set = (some: Partial<Done>) => {
    setForm({ ...form, ...some });
    setProblem(null);
  };

  function check(): FieldProblem | null {
    const wrong = problemOfParts(form.on);
    if (wrong) return { id: `${id}-${wrong.part}`, message: t("en", wrong.message) };
    const on = toPartialDate(form.on);
    const year = (message: CopyKey) => ({ id: `${id}-year`, message: t("en", message) });
    if (!on) return year("checkups.done.dateNeeded");
    if (on.value > todayHere().slice(0, on.value.length)) return year("checkups.done.future");
    if (isOver(form.nextOn, null)) {
      return { id: `${id}-next`, message: t("en", "checkups.change.past") };
    }
    return null;
  }

  function request() {
    const on = toPartialDate(form.on);
    if (!on) throw new Error("no date");
    const all = {
      ...{ checkup: checkup.id, on, test: form.test || null },
      ...(form.nextOn && { nextOn: form.nextOn }),
    };
    return api.addCheckupDate({ ...all, draftId: sending.draftId(all, { untilSaved: true }) });
  }

  return (
    <CheckupForm
      title="checkups.done.title"
      {...{ sending, check, problem, setProblem, request, forget }}
      {...props}
    >
      <PartialDate
        id={id}
        label={t("en", "checkups.done.date")}
        value={form.on}
        onChange={(on) => set({ on })}
        problem={problem}
      />
      {checkup.tests.length > 0 ? (
        <Labelled id={`${id}-test`} label={t("en", "checkups.test.label")} problem={problem}>
          {(box) => (
            <select
              {...box}
              value={form.test}
              onChange={(e) => set({ test: e.target.value as CheckupTest | "" })}
            >
              <option value="">{t("en", "checkups.test.unknown")}</option>
              {checkup.tests.map((test) => (
                <option key={test} value={test}>
                  {t("en", `checkups.test.${test}`)}
                </option>
              ))}
            </select>
          )}
        </Labelled>
      ) : null}
      <Field
        id={`${id}-next`}
        type="date"
        label={t("en", "checkups.done.nextTitle")}
        hint={t("en", "checkups.done.nextHint")}
        value={form.nextOn}
        onChange={(nextOn) => set({ nextOn })}
        problem={problem}
      />
    </CheckupForm>
  );
}

type Next = { interval: string; nextOn: string };

/** Null for nothing, and undefined for what is no number of months. */
function monthsIn(interval: string): number | null | undefined {
  const text = interval.trim();
  if (!text) return null;
  const months = /^\d{1,3}$/.test(text) ? Number(text) : 0;
  return months >= 1 && months <= MOST_INTERVAL_MONTHS ? months : undefined;
}

const problemOfNext = (id: string, form: Next, saved: string | null): FieldProblem | null => {
  if (monthsIn(form.interval) === undefined) {
    return { id: `${id}-interval`, message: t("en", "checkups.change.intervalWrong") };
  }
  if (isOver(form.nextOn, saved)) {
    return { id: `${id}-next`, message: t("en", "checkups.change.past") };
  }
  return null;
};

function NextFields({
  id,
  form,
  set,
  problem,
}: {
  id: string;
  form: Next;
  set: (some: Partial<Next>) => void;
  problem: FieldProblem | null;
}) {
  return (
    <>
      <Field
        id={`${id}-interval`}
        inputMode="numeric"
        autoComplete="off"
        maxLength={3}
        label={t("en", "checkups.change.interval")}
        hint={t("en", "checkups.change.intervalHint")}
        value={form.interval}
        onChange={(interval) => set({ interval })}
        problem={problem}
      />
      <Field
        id={`${id}-next`}
        type="date"
        label={t("en", "checkups.change.next")}
        hint={t("en", "checkups.done.nextHint")}
        value={form.nextOn}
        onChange={(nextOn) => set({ nextOn })}
        problem={problem}
      />
    </>
  );
}

export function NextForm({ checkup, ...props }: FormProps & { checkup: Checkup }) {
  const { ownIntervalMonths, ownNextOn } = checkup;
  const key = `checkup:next:${checkup.id}`;
  const saved = { interval: String(ownIntervalMonths ?? ""), nextOn: ownNextOn ?? "" };
  const [form, setForm, forget] = useDraft<Next>(key, saved);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const sending = useSend(key);
  const id = `next-${checkup.id}`;

  const request = () =>
    api.changeCheckup({
      checkup: checkup.id,
      // Only what they changed, so that another tab's change stays.
      ...(form.interval !== saved.interval && { intervalMonths: monthsIn(form.interval) ?? null }),
      ...(form.nextOn !== saved.nextOn && { nextOn: form.nextOn || null }),
    });

  return (
    <CheckupForm
      title="checkups.change.title"
      {...(checkup.sources.length > 0 && { hint: "checkups.change.hint" as const })}
      {...{ sending, problem, setProblem, request, forget }}
      check={() => problemOfNext(id, form, ownNextOn)}
      {...props}
    >
      <NextFields
        {...{ id, form, problem }}
        set={(some) => {
          setForm({ ...form, ...some });
          setProblem(null);
        }}
      />
    </CheckupForm>
  );
}

type Own = Next & { name: string };
const NOTHING: Own = { name: "", interval: "", nextOn: "" };

export function AddForm(props: FormProps) {
  const [form, setForm, forget] = useDraft<Own>("checkup:new", NOTHING);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const sending = useSend("checkup:new");
  const set = (some: Partial<Own>) => {
    setForm({ ...form, ...some });
    setProblem(null);
  };
  const name = {
    id: "checkup-name",
    label: t("en", "checkups.add.name"),
    value: form.name,
  };
  const check = () =>
    findProblem([
      {
        ...name,
        limit: CHECKUP_NAME_LIMIT,
        needed: t("en", "checkups.add.nameNeeded"),
        isName: true,
      },
    ]) ?? problemOfNext("own", form, null);

  function request() {
    const all = {
      name: form.name.trim(),
      intervalMonths: monthsIn(form.interval) ?? null,
      nextOn: form.nextOn || null,
    };
    return api.addCheckup({ ...all, draftId: sending.draftId(all, { untilSaved: true }) });
  }

  return (
    <CheckupForm
      title="checkups.add.title"
      hint="checkups.add.hint"
      {...{ sending, check, problem, setProblem, request, forget }}
      {...props}
    >
      <Field
        {...name}
        autoComplete="off"
        onChange={(value) => set({ name: value })}
        problem={problem}
      />
      <NextFields id="own" {...{ form, set, problem }} />
    </CheckupForm>
  );
}
