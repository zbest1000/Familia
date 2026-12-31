import { t, type CopyKey } from "@familia/copy";
import {
  canBeSeen,
  CHECKUP_NAME_LIMIT,
  hasHiddenCharacters,
  MOST_INTERVAL_MONTHS,
  NO_DATE,
  partsOfDate,
  problemOfParts,
  todayHere,
  toPartialDate,
  type Checkup,
  type Checkups,
  type CheckupTest,
  type DateParts,
} from "@familia/domain";
import { checkupProblem, isNotFound, type CheckupProblem } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { nameOf } from "../../lib/me/checkups";
import { whyNotWhole, whyWrongText } from "../../lib/me/fields";
import { useForm, type Form } from "../../lib/use-form";
import {
  Button,
  DateField,
  OneChoice,
  SaveButton,
  SavedAlready,
  SaveFoot,
  Screen,
  Text,
  TextField,
  useBack,
  Whole,
} from "../../ui";

import { FormTitle } from "./care-parts";

export type FormProps = {
  /** Takes the list as it is now. */
  onSaved: (checkups: Checkups) => void;
  onCancel: () => void;
};

const PROBLEMS: Record<CheckupProblem, CopyKey> = {
  already_saved: "checkups.done.already",
  too_many: "checkups.done.tooMany",
  future: "checkups.done.future",
  before_birth: "checkups.done.beforeBirth",
  past: "checkups.change.past",
};

/** What the API said about a checkup, or null if it has no sentence of its own. */
export async function whyRefused(err: unknown): Promise<string | null> {
  const code = await checkupProblem(err);
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  if (code) return t("en", PROBLEMS[code]);
  return isNotFound(err) ? t("en", "checkups.gone") : null;
}

type Values = {
  on: DateParts;
  test: CheckupTest | null;
  interval: string;
  nextOn: DateParts;
  name: string;
};

/** One form for the three: a date that is over, what the doctor said, and an own checkup. */
function useCheckupForm(
  name: string,
  { onSaved, onCancel }: FormProps,
  options: {
    start?: Partial<Values>;
    check: (values: Values) => { field: keyof Values & string; message: string } | null;
    save: (values: Values, draftId: string) => Promise<Checkups>;
  },
) {
  const answer = useRef<Checkups | null>(null);
  const start: Values = {
    ...{ on: NO_DATE, test: null, interval: "", nextOn: NO_DATE, name: "" },
    ...options.start,
  };
  const whole = (typed: Partial<Values>): Values => ({ ...start, ...typed });
  // Only what they typed, so that a draft never brings back something older.
  const typed = useForm<Partial<Values>>({
    name,
    start: {},
    isEmpty: (some) => JSON.stringify(whole(some)) === JSON.stringify(start),
    check: (some) => options.check(whole(some)),
    save: async (some, { draftId }) => {
      answer.current = await options.save(whole(some), draftId);
    },
    onSaved: () => answer.current && onSaved(answer.current),
    explain: whyRefused,
  });
  const form: Form<Values> = {
    ...typed,
    values: whole(typed.values),
    now: () => whole(typed.now()),
  };
  function onClose() {
    form.discard();
    onCancel();
  }
  return { form, onClose };
}

function Frame({
  checkup,
  title,
  hint,
  form,
  onClose,
  children,
}: {
  checkup: Checkup;
  title: CopyKey;
  hint?: CopyKey;
  form: Form<Values>;
  onClose: () => void;
  children: ReactNode;
}) {
  // It opens in place, so the Back button of Android closes the form, not the screen.
  useBack(() => {
    if (!form.busy) onClose();
    return true;
  });
  return (
    <Whole>
      <View style={styles.form}>
        <FormTitle of={nameOf(checkup)}>{t("en", title)}</FormTitle>
        {hint ? (
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", hint)}
          </Text>
        ) : null}
        {children}
        <SaveButton form={form} label={t("en", "action.save")} />
        <Button
          look="quiet"
          label={t("en", "action.cancel")}
          disabled={form.busy}
          onPress={onClose}
        />
      </View>
    </Whole>
  );
}

const dayIn = (parts: DateParts): string | null => toPartialDate(parts)?.value ?? null;

/** What was saved before may stay, also if it is over by now. */
function whyWrongNext(parts: DateParts, saved: string | null) {
  const half = whyNotWhole(parts, t("en", "date.notWhole"));
  if (half) return { field: "nextOn" as const, message: half };
  const day = dayIn(parts);
  const isOver = day !== null && day !== saved && day < todayHere();
  return isOver ? { field: "nextOn" as const, message: t("en", "checkups.change.past") } : null;
}

export function DoneForm({ checkup, ...props }: FormProps & { checkup: Checkup }) {
  const { form, onClose } = useCheckupForm(`checkup:done:${checkup.id}`, props, {
    check: (values) => {
      const wrong = problemOfParts(values.on);
      if (wrong) return { field: "on", message: t("en", wrong.message) };
      const on = dayIn(values.on);
      if (!on) return { field: "on", message: t("en", "checkups.done.dateNeeded") };
      if (on > todayHere().slice(0, on.length)) {
        return { field: "on", message: t("en", "checkups.done.future") };
      }
      return whyWrongNext(values.nextOn, null);
    },
    save: (values, draftId) => {
      const on = toPartialDate(values.on);
      if (!on) throw new Error("check refuses this");
      const nextOn = dayIn(values.nextOn);
      return api.addCheckupDate({
        ...{ checkup: checkup.id, on, test: values.test, draftId },
        ...(nextOn && { nextOn }),
      });
    },
  });
  const { values, set, busy } = form;
  return (
    <Frame checkup={checkup} title="checkups.done.title" form={form} onClose={onClose}>
      <DateField
        name="on"
        quick
        label={t("en", "checkups.done.date")}
        hint={t("en", "date.hint")}
        value={values.on}
        onChange={(on) => set({ on })}
        problem={form.problemOf("on")}
        disabled={busy}
      />
      {checkup.tests.length > 0 ? (
        <OneChoice<string>
          label={t("en", "checkups.test.label")}
          needed
          choices={[
            { value: "", label: t("en", "checkups.test.unknown") },
            ...checkup.tests.map((test) => ({
              value: test,
              label: t("en", `checkups.test.${test}`),
            })),
          ]}
          value={values.test ?? ""}
          onChange={(test) => set({ test: checkup.tests.find((one) => one === test) ?? null })}
          disabled={busy}
        />
      ) : null}
      <DateField
        name="nextOn"
        label={t("en", "checkups.done.nextTitle")}
        hint={t("en", "checkups.done.nextHint")}
        value={values.nextOn}
        onChange={(nextOn) => set({ nextOn })}
        needsDay
        problem={form.problemOf("nextOn")}
        disabled={busy}
      />
    </Frame>
  );
}

/** Null for nothing, and undefined for what is no number of months. */
function monthsIn(interval: string): number | null | undefined {
  const text = interval.trim();
  if (!text) return null;
  const months = /^\d{1,3}$/.test(text) ? Number(text) : 0;
  return months >= 1 && months <= MOST_INTERVAL_MONTHS ? months : undefined;
}

const whyWrongInterval = ({ interval }: Values) =>
  monthsIn(interval) === undefined
    ? { field: "interval" as const, message: t("en", "checkups.change.intervalWrong") }
    : null;

function NextFields({ form }: { form: Form<Values> }) {
  const { values, set, busy } = form;
  return (
    <>
      <TextField
        name="interval"
        label={t("en", "checkups.change.interval")}
        hint={t("en", "checkups.change.intervalHint")}
        value={values.interval}
        onChange={(interval) => set({ interval })}
        inputMode="numeric"
        keyboardType="number-pad"
        maxLength={3}
        problem={form.problemOf("interval")}
        disabled={busy}
      />
      <DateField
        name="nextOn"
        label={t("en", "checkups.change.next")}
        hint={t("en", "checkups.done.nextHint")}
        value={values.nextOn}
        onChange={(nextOn) => set({ nextOn })}
        needsDay
        problem={form.problemOf("nextOn")}
        disabled={busy}
      />
    </>
  );
}

export function NextForm({ checkup, ...props }: FormProps & { checkup: Checkup }) {
  const { ownIntervalMonths, ownNextOn } = checkup;
  const { form, onClose } = useCheckupForm(`checkup:next:${checkup.id}`, props, {
    start: {
      interval: String(ownIntervalMonths ?? ""),
      nextOn: ownNextOn ? partsOfDate({ value: ownNextOn, precision: "day" }) : NO_DATE,
    },
    check: (values) => whyWrongInterval(values) ?? whyWrongNext(values.nextOn, ownNextOn),
    save: (values) => {
      const [months, nextOn] = [monthsIn(values.interval) ?? null, dayIn(values.nextOn)];
      return api.changeCheckup({
        checkup: checkup.id,
        // Only what they changed, so that a change on another device stays.
        ...(months !== ownIntervalMonths && { intervalMonths: months }),
        ...(nextOn !== ownNextOn && { nextOn }),
      });
    },
  });
  return (
    <Frame
      checkup={checkup}
      title="checkups.change.title"
      {...(checkup.sources.length > 0 && { hint: "checkups.change.hint" as const })}
      form={form}
      onClose={onClose}
    >
      <NextFields form={form} />
    </Frame>
  );
}

/** One of their own, on a page of its own. Going back keeps what they typed, and Cancel doesn't. */
export function AddForm(props: FormProps) {
  const { form, onClose } = useCheckupForm("checkup:new", props, {
    check: (values) => {
      const { name } = values;
      if (!canBeSeen(name)) return { field: "name", message: t("en", "checkups.add.nameNeeded") };
      const wrong =
        whyWrongText(t("en", "checkups.add.name"), name, CHECKUP_NAME_LIMIT) ??
        (hasHiddenCharacters(name.trim()) ? t("en", "name.hidden") : null);
      if (wrong) return { field: "name", message: wrong };
      return whyWrongInterval(values) ?? whyWrongNext(values.nextOn, null);
    },
    save: (values, draftId) =>
      api.addCheckup({
        name: values.name.trim(),
        intervalMonths: monthsIn(values.interval) ?? null,
        nextOn: dayIn(values.nextOn),
        draftId,
      }),
  });
  return (
    <Screen
      head="compact"
      title={t("en", "checkups.add.title")}
      intro={t("en", "checkups.add.hint")}
      foot={<SaveFoot form={form} label={t("en", "action.save")} />}
    >
      <SavedAlready form={form} />
      <TextField
        name="name"
        label={t("en", "checkups.add.name")}
        value={form.values.name}
        onChange={(name) => form.set({ name })}
        problem={form.problemOf("name")}
        disabled={form.busy}
      />
      <NextFields form={form} />
      <Button
        look="quiet"
        label={t("en", "action.cancel")}
        disabled={form.busy}
        onPress={onClose}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: space.s5 } });
