import { t, type CopyKey } from "@familia/copy";
import {
  isCalendarDay,
  knownInWords,
  NO_DATE,
  problemOfParts,
  writtenParts,
  type DateParts,
} from "@familia/domain";
import { ink, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { useLocale } from "../lib/signed-in";

import { Icon } from "./Icon";
import { looks, MIN_TARGET } from "./looks";

const TICK = "M5 12l5 5 9-10";

const PARTS: { part: "year" | "month" | "day"; name: CopyKey; length: number }[] = [
  { part: "year", name: "date.year", length: 4 },
  { part: "month", name: "date.month", length: 2 },
  { part: "day", name: "date.day", length: 2 },
];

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
  disabled = false,
}: {
  label: string;
  value: DateParts;
  onChange: (value: DateParts) => void;
  /** Without one it says that the year alone is fine, unless it `needsDay`. */
  hint?: string;
  problem?: string | null;
  needsDay?: boolean;
  /** Offers "I don't know". Then `value.unknown` says so. */
  canBeUnknown?: boolean;
  disabled?: boolean;
}) {
  const locale = useLocale();
  const known = writtenParts(value);
  const help = hint ?? (needsDay ? undefined : t("en", "date.hint"));
  return (
    <View style={styles.field}>
      <Text variant="bodySmall" style={styles.label}>
        {label}
      </Text>
      {help ? (
        <Text variant="bodySmall" emphasis="secondary">
          {help}
        </Text>
      ) : null}
      <View style={styles.parts}>
        {PARTS.map(({ part, name, length }) => (
          <View key={part} style={styles.part}>
            <Text variant="label" emphasis="secondary">
              {t("en", name)}
            </Text>
            <TextInput
              accessibilityLabel={`${label}: ${t("en", name)}`}
              accessibilityHint={problem ?? help}
              editable={!disabled}
              inputMode="numeric"
              maxLength={length}
              // eslint-disable-next-line security/detect-object-injection -- one of three names
              value={value[part]}
              onChangeText={(text) =>
                onChange({ ...value, [part]: text.replace(/\D/g, ""), unknown: false })
              }
              style={[looks.field, problem ? looks.fieldWrong : undefined]}
            />
          </View>
        ))}
      </View>
      {/* A month as a number can be taken for a day, so it is said in words. */}
      {known && !problemOfParts(value) ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "phone.dateSoFar", { date: knownInWords(locale, known) })}
        </Text>
      ) : null}
      {problem ? (
        <Text variant="bodySmall" style={looks.problem}>
          {problem}
        </Text>
      ) : null}
      {canBeUnknown ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`${label}: ${t("en", "date.dontKnow")}`}
          accessibilityState={{ checked: value.unknown, disabled }}
          disabled={disabled}
          onPress={() => onChange({ ...NO_DATE, unknown: !value.unknown })}
          style={styles.unknown}
        >
          <View style={[styles.box, value.unknown && styles.boxOn]}>
            {value.unknown ? <Icon lines={TICK} color="#FFFFFF" /> : null}
          </View>
          <Text>{t("en", "date.dontKnow")}</Text>
        </Pressable>
      ) : null}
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
  field: { gap: space.s1 },
  label: { fontWeight: "500" },
  parts: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
  part: { flexGrow: 1, flexBasis: 88, gap: space.s1 },
  unknown: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space.s3,
    minHeight: MIN_TARGET,
  },
  box: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: ink[400],
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { backgroundColor: ink[900], borderColor: ink[900] },
});
