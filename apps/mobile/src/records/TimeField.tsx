import { t, type CopyKey } from "@familia/copy";
import { NO_DATE, type DateParts } from "@familia/domain";
import { space } from "@familia/tokens";
import { useContext, useRef, type RefObject } from "react";
import { Keyboard, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";

import {
  Checkbox,
  DateField,
  fieldLook,
  focusInput,
  OneChoice,
  readFrom,
  Text,
  useFindable,
  useFocus,
  usePage,
  Whole,
  WholeContext,
  Wrong,
  cursor,
} from "../ui";

/** As wide as the month and the day above it. */
const WIDTH = 64;

/** What a time has, besides its date. */
export type TimePart = "hour" | "minute" | "clock";

/** The name by which the page finds the line with the time, below the date. */
export const timeOfField = (name: string): string => `${name}-time`;

type Props = {
  name: string;
  label: string;
  value: DateParts;
  onChange: (value: DateParts) => void;
  problem: string | null;
  /** The part of the time that the problem is about. Null if it is about the date. */
  wrongPart: TimePart | null;
  /** Whether the clock there has AM and PM. */
  hasHalves: boolean;
  disabled: boolean;
};

/**
 * A date with a time, if they know it, on the clock of the person's country. The form has it that
 * way already (`onClock`). If the time is wrong, that is said below the time, and the page goes there. It
 * begins at the question, as long as both have room.
 */
export const TimeField = (props: Props) => (
  <Whole>
    <DateAndTime {...props} />
  </Whole>
);

function DateAndTime({
  name,
  label,
  value,
  onChange,
  problem,
  wrongPart,
  hasHalves,
  disabled,
}: Props) {
  const hour = useRef<TextInput>(null);
  const minute = useRef<TextInput>(null);
  const wrong = useRef<View>(null);
  const { typesIn } = usePage();
  const whole = useContext(WholeContext);
  const isTyped = wrongPart === "hour" || wrongPart === "minute";
  const time = useFindable(
    timeOfField(name),
    label,
    () => {
      if (isTyped) return focusInput(wrongPart === "hour" ? hour : minute);
      // AM or PM is not typed, so there is only something to read, and the keyboard is in the way.
      Keyboard.dismiss();
      readFrom(wrong);
    },
    isTyped,
  );
  const problemOfTime = wrongPart ? problem : null;

  function change(some: Partial<DateParts>) {
    const next = { ...value, ...some, unknown: false };
    if (!hasHalves) next.clock = next.hour || next.minute ? "24" : "";
    onChange(next);
  }
  const box = (part: "hour" | "minute", title: CopyKey, input: RefObject<TextInput | null>) => (
    <Box
      input={input}
      title={t("en", title)}
      question={label}
      problem={wrongPart === part ? problem : null}
      disabled={disabled}
      // eslint-disable-next-line security/detect-object-injection -- one of two names
      value={value[part]}
      onType={(text) => change({ [part]: text })}
    />
  );
  return (
    <View style={styles.field}>
      <DateField
        {...{ name, label, value, onChange, disabled }}
        problem={wrongPart ? null : problem}
      />
      <View
        ref={time}
        collapsable={false}
        // They have left the date above it, which is a question of its own.
        onFocus={() => typesIn({ box: time, whole })}
        style={styles.time}
      >
        <View style={styles.parts}>
          {box("hour", "date.hour", hour)}
          {box("minute", "date.minute", minute)}
          {hasHalves ? (
            <OneChoice
              label={`${label}: ${t("en", "date.half")}`}
              hidesLabel
              besideFields
              choices={[
                { value: "am", label: t("en", "date.am") },
                { value: "pm", label: t("en", "date.pm") },
              ]}
              value={value.clock}
              onChange={(clock) => change({ clock: (clock ?? "") as DateParts["clock"] })}
              disabled={disabled}
            />
          ) : null}
        </View>
        {problemOfTime ? <Wrong ref={wrong} text={problemOfTime} /> : null}
      </View>
      {/* Below both, because it is an answer in place of both. */}
      <Checkbox
        label={t("en", "date.dontKnow")}
        accessibilityLabel={`${label}: ${t("en", "date.dontKnow")}`}
        isOn={value.unknown}
        disabled={disabled}
        onChange={(unknown) => onChange({ ...NO_DATE, unknown })}
      />
    </View>
  );
}

function Box({
  input,
  title,
  question,
  value,
  onType,
  problem,
  disabled,
}: {
  input: RefObject<TextInput | null>;
  title: string;
  question: string;
  value: string;
  onType: (text: string) => void;
  problem: string | null;
  disabled: boolean;
}) {
  const { isFocused, ...focus } = useFocus();
  const { fontScale } = useWindowDimensions();
  return (
    <View style={[styles.part, { width: WIDTH * Math.max(1, fontScale) }]}>
      <Text variant="label" emphasis="secondary">
        {title}
      </Text>
      <TextInput
        ref={input}
        {...cursor}
        {...focus}
        accessibilityLabel={`${question}: ${title}`}
        accessibilityHint={problem ?? undefined}
        editable={!disabled}
        inputMode="numeric"
        maxLength={2}
        value={value}
        onChangeText={(text) => onType(text.replace(/\D/g, ""))}
        style={fieldLook({ focused: isFocused, wrong: !!problem, disabled })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.s3 },
  time: { gap: space.s1 },
  parts: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: space.s2 },
  part: { gap: space.s1, maxWidth: "100%" },
});
