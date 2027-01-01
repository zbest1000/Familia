import { t, type CopyKey } from "@familia/copy";
import {
  addDays,
  isCalendarDay,
  knownInWords,
  NO_DATE,
  partsOfDate,
  problemOfParts,
  todayHere,
  writtenParts,
  type DateParts,
} from "@familia/domain";
import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { useRef } from "react";
import { StyleSheet, View, type TextInput } from "react-native";

import { orderOfDate, wholeDayInWords, type DatePart } from "../lib/dates";
import { useLocale } from "../lib/signed-in";

import { OneChoice } from "./Chips";
import { Checkbox, fieldLook, Question, useFocus } from "./field-parts";
import { Input } from "./Input";
import { cursor } from "./looks";
import { useBoxWidth, useScreenReader } from "./phone";

import type { RefObject } from "react";

const PARTS: Record<DatePart, { name: CopyKey; length: number; width: number }> = {
  year: { name: "date.year", length: 4, width: 88 },
  month: { name: "date.month", length: 2, width: 64 },
  day: { name: "date.day", length: 2, width: 64 },
};

type Props = {
  label: string;
  value: DateParts;
  onChange: (value: DateParts) => void;
  /** Without one it says that the year alone is fine, unless it `needsDay`. */
  hint?: string;
  problem?: string | null;
  needsDay?: boolean;
  /** Offers "I don't know". Then `value.unknown` says so. */
  canBeUnknown?: boolean;
  /** Offers today and yesterday, where it is likely one of them. */
  quick?: boolean;
  disabled?: boolean;
  /** Its name in `useForm`, so that the page can go to it if something is wrong with it. */
  name?: string;
  hidesLabel?: boolean;
};

/**
 * A date that is typed, as on the website. `value` is a `DateParts` of @familia/domain: begin
 * with `NO_DATE` or `partsOfDate(saved)`, check it with `whyWrongDate`, and send
 * `toPartialDate(value)`, or `wholeDay(value)` where the API needs a day.
 */
export function DateField({
  label,
  value,
  onChange,
  hint,
  problem,
  needsDay = false,
  canBeUnknown = false,
  quick = false,
  disabled = false,
  name,
  hidesLabel = false,
}: Props) {
  const locale = useLocale();
  const isHeard = useScreenReader();
  const order = orderOfDate(locale);
  const first = useRef<TextInput>(null);
  const second = useRef<TextInput>(null);
  const third = useRef<TextInput>(null);
  const inputs = [first, second, third];
  /** They began with an empty date and correct nothing. */
  const isFresh = useRef(false);
  const help = hint ?? (needsDay ? undefined : t("en", "date.hint"));
  const inWords = dateSoFar(locale, value);
  const wrong = problem ? wrongParts(value, order, needsDay) : [];

  function onType(part: DatePart, at: number, typed: string) {
    const text = typed.replace(/\D/g, "");
    // eslint-disable-next-line security/detect-object-injection -- one of three names
    const before = value[part];
    if (!value.year && !value.month && !value.day) isFresh.current = true;
    if (text.length < before.length) isFresh.current = false;
    onChange({ ...value, [part]: text, unknown: false });
    const next = order[at + 1];
    // For someone who listens, a field that changes by itself is a riddle.
    if (!isFresh.current || isHeard || next === undefined) return;
    // eslint-disable-next-line security/detect-object-injection -- one of three names
    if (text.length === PARTS[part].length && !value[next]) inputs.at(at + 1)?.current?.focus();
  }

  const after = canBeUnknown ? (
    <Checkbox
      label={t("en", "date.dontKnow")}
      accessibilityLabel={`${label}: ${t("en", "date.dontKnow")}`}
      isOn={value.unknown}
      disabled={disabled}
      onChange={(unknown) => onChange({ ...NO_DATE, unknown })}
    />
  ) : null;

  return (
    <Question
      {...{ label, problem, name, hidesLabel }}
      hint={help}
      input={inputs[wrong[0] ? order.indexOf(wrong[0]) : 0]}
      after={after}
    >
      <View style={styles.answer}>
        {quick ? <Quick {...{ label, value, onChange, disabled }} /> : null}
        <View style={styles.parts}>
          {order.map((part, at) => (
            <Part
              key={part}
              input={inputs.at(at)}
              question={label}
              part={part}
              // eslint-disable-next-line security/detect-object-injection -- one of three names
              value={value[part]}
              onType={(text) => onType(part, at, text)}
              onNext={() => inputs.at(at + 1)?.current?.focus()}
              isLast={at === order.length - 1}
              help={problem ?? help}
              isWrong={wrong.includes(part)}
              disabled={disabled}
            />
          ))}
        </View>
        {/* A month as a number can be taken for a day, so it is said in words. */}
        {inWords ? (
          <Text variant="bodySmall" emphasis="secondary">
            {inWords}
          </Text>
        ) : null}
      </View>
    </Question>
  );
}

/**
 * Which of the three are wrong: the one that can't be right, or those that are missing. If what is
 * wrong is the whole date, such as one that is still to come, it is all of them.
 */
function wrongParts(value: DateParts, order: readonly DatePart[], needsDay: boolean): DatePart[] {
  const part = problemOfParts(value)?.part;
  const one = order.filter((name) => name === part);
  if (one.length > 0) return one;
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const missing = order.filter((name) => !value[name]);
  if (missing.length === order.length && !needsDay) return ["year"];
  return needsDay && missing.length > 0 ? missing : [...order];
}

/** Null for the year alone: that says already what it says. */
function dateSoFar(locale: string, value: DateParts): string | null {
  const known = writtenParts(value);
  if (!known || !value.month || problemOfParts(value)) return null;
  return isCalendarDay(known) ? wholeDayInWords(locale, known) : knownInWords(locale, known);
}

function Quick({
  label,
  value,
  onChange,
  disabled,
}: Pick<Props, "label" | "value" | "onChange" | "disabled">) {
  const today = todayHere();
  return (
    <OneChoice
      label={label}
      hidesLabel
      choices={[
        { value: today, label: t("en", "phone.ui.today") },
        { value: addDays(today, -1), label: t("en", "phone.ui.yesterday") },
      ]}
      value={wholeDay(value)}
      disabled={disabled ?? false}
      onChange={(day) =>
        onChange(day ? partsOfDate({ value: day, precision: "day" }) : { ...NO_DATE })
      }
    />
  );
}

function Part({
  input,
  question,
  part,
  value,
  onType,
  onNext,
  isLast,
  help,
  isWrong,
  disabled,
}: {
  input: RefObject<TextInput | null> | undefined;
  question: string;
  part: DatePart;
  value: string;
  onType: (text: string) => void;
  onNext: () => void;
  isLast: boolean;
  help: string | undefined;
  isWrong: boolean;
  disabled: boolean;
}) {
  const { isFocused, ...focus } = useFocus();
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const { name, length, width: least } = PARTS[part];
  const width = useBoxWidth(least, length, t("en", name));
  return (
    <View style={[styles.part, { width }]}>
      <Text variant="label" emphasis="secondary">
        {t("en", name)}
      </Text>
      <Input
        {...cursor}
        {...focus}
        {...(input && { ref: input })}
        accessibilityLabel={`${question}: ${t("en", name)}`}
        accessibilityHint={help}
        editable={!disabled}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={length}
        value={value}
        onChangeText={onType}
        {...(!isLast && {
          returnKeyType: "next" as const,
          submitBehavior: "submit" as const,
          onSubmitEditing: onNext,
        })}
        style={fieldLook({ focused: isFocused, wrong: isWrong, disabled })}
      />
    </View>
  );
}

/** What to say if this can't be a date, or null. An empty one is fine, unless it `needsDay`. */
export function whyWrongDate(value: DateParts, { needsDay = false } = {}): string | null {
  const wrong = problemOfParts(value);
  if (wrong) return t("en", wrong.message);
  return needsDay && !value.day ? t("en", "date.notWhole") : null;
}

/** "2027-03-04", or null if they did not say a whole day. */
export function wholeDay(value: DateParts): string | null {
  const written = writtenParts(value);
  return isCalendarDay(written) ? written : null;
}

const styles = StyleSheet.create({
  answer: { gap: space.s2 },
  parts: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
  part: { gap: space.s1, maxWidth: "100%" },
});
