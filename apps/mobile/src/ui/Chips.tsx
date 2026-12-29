import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Question, type Asked } from "./field-parts";
import { Icon, ICONS } from "./Icon";
import { colors, corners, MIN_TARGET } from "./looks";

import type { ReactNode } from "react";

export type Choice<V> = { value: V; label: string };

type Shared<V> = Asked & {
  choices: readonly Choice<V>[];
  disabled?: boolean;
  /** One on each line, over the whole width. By itself, that is so for up to five long ones. */
  stacked?: boolean;
};

/** Longer ones than this are read more easily below each other. */
const LONG = 24;
const MOST_STACKED = 5;

/** One of several answers. Pressing the same one again takes it back, unless `needed`. */
export function OneChoice<V extends string | number | boolean>({
  value,
  onChange,
  needed = false,
  ...shared
}: Shared<V> & {
  /** Undefined or null: not answered. Never choose one for them. */
  value: V | null | undefined;
  onChange: (value: V | undefined) => void;
  needed?: boolean;
}) {
  return (
    <Group {...shared}>
      {(choice, isStacked) => (
        <Chip
          key={String(choice.value)}
          role="radio"
          choice={choice}
          question={shared.label}
          isOn={choice.value === value}
          isStacked={isStacked}
          disabled={shared.disabled}
          onPress={() => onChange(choice.value === value && !needed ? undefined : choice.value)}
        />
      )}
    </Group>
  );
}

/** Any number of answers. */
export function ManyChoices<V extends string | number>({
  values,
  onChange,
  ...shared
}: Shared<V> & { values: readonly V[]; onChange: (values: V[]) => void }) {
  return (
    <Group {...shared}>
      {(choice, isStacked) => {
        const isOn = values.includes(choice.value);
        const others = values.filter((value) => value !== choice.value);
        return (
          <Chip
            key={String(choice.value)}
            role="checkbox"
            choice={choice}
            question={shared.label}
            isOn={isOn}
            isStacked={isStacked}
            disabled={shared.disabled}
            onPress={() => onChange(isOn ? others : [...values, choice.value])}
          />
        );
      }}
    </Group>
  );
}

function Group<V>({
  choices,
  stacked,
  children,
  disabled: _,
  ...asked
}: Shared<V> & { children: (choice: Choice<V>, isStacked: boolean) => ReactNode }) {
  const isStacked =
    stacked ?? (choices.length <= MOST_STACKED && choices.some(({ label }) => label.length > LONG));
  return (
    <Question {...asked}>
      <View style={isStacked ? styles.stack : styles.chips}>
        {choices.map((choice) => children(choice, isStacked))}
      </View>
    </Question>
  );
}

function Chip<V>({
  role,
  choice,
  question,
  isOn,
  isStacked,
  disabled = false,
  onPress,
}: {
  role: "radio" | "checkbox";
  choice: Choice<V>;
  question: string;
  isOn: boolean;
  isStacked: boolean;
  disabled?: boolean | undefined;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={`${question}: ${choice.label}`}
      accessibilityState={{ checked: isOn, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        isStacked && styles.stacked,
        pressed && styles.pressed,
        isOn && (isStacked ? styles.stackedOn : styles.on),
        disabled && styles.off,
      ]}
    >
      {isStacked || isOn ? (
        <View style={styles.tick}>
          {isOn ? (
            <Icon
              lines={ICONS.tick}
              color={disabled ? colors.offText : colors.chosenEdge}
              size={16}
            />
          ) : (
            // Only where they stand below each other: there it has a place of its own.
            <View style={[styles.mark, role === "checkbox" && styles.markOfMany]} />
          )}
        </View>
      ) : null}
      <Text style={disabled ? styles.offWords : styles.words}>{choice.label}</Text>
    </Pressable>
  );
}

/**
 * What a list shows, in one line that moves sideways. Only for that, and not for an answer. It
 * goes to the edges of the page, so that the last one is cut off and it is clear that there is more.
 */
export function Filters<V extends string | number>({
  label,
  choices,
  value,
  onChange,
}: {
  /** What is chosen here, for a screen reader. */
  label: string;
  choices: readonly Choice<V>[];
  value: V;
  onChange: (value: V) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.filters}
      contentContainerStyle={styles.filtersIn}
    >
      {choices.map((choice) => {
        const isOn = choice.value === value;
        return (
          <Pressable
            key={String(choice.value)}
            accessibilityRole="radio"
            accessibilityLabel={`${label}: ${choice.label}`}
            accessibilityState={{ checked: isOn }}
            onPress={() => onChange(choice.value)}
            style={({ pressed }) => [
              styles.chip,
              styles.filter,
              pressed && styles.pressed,
              isOn && styles.on,
            ]}
          >
            {isOn ? (
              <View style={styles.tick}>
                <Icon lines={ICONS.tick} color={colors.chosenEdge} size={16} />
              </View>
            ) : null}
            <Text style={styles.words}>{choice.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// As wide with the tick as without it, so that no other answer moves: the tick and the wider edge
// take their room from both sides.
const TICK = 16;
const BESIDE_TICK = space.s1;
const SIDE = 22;

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
  stack: { gap: space.s2 },
  chip: {
    flexDirection: "row",
    minHeight: MIN_TARGET,
    minWidth: MIN_TARGET,
    maxWidth: "100%",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: SIDE,
    paddingVertical: space.s2,
    borderRadius: corners.answer,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: colors.page,
  },
  on: {
    paddingHorizontal: SIDE - 1 - (TICK + BESIDE_TICK) / 2,
    paddingVertical: space.s2 - 1,
    borderWidth: 2,
    borderColor: colors.chosenEdge,
    backgroundColor: colors.chosen,
  },
  // Here there is room for the tick from the start.
  stacked: { justifyContent: "flex-start", paddingHorizontal: space.s3, gap: space.s1 },
  stackedOn: {
    paddingHorizontal: space.s3 - 1,
    paddingVertical: space.s2 - 1,
    borderWidth: 2,
    borderColor: colors.chosenEdge,
    backgroundColor: colors.chosen,
  },
  pressed: { backgroundColor: colors.soft },
  off: { backgroundColor: colors.off, borderColor: colors.off },
  tick: { width: TICK, marginRight: BESIDE_TICK },
  mark: {
    width: TICK,
    height: TICK,
    borderRadius: TICK / 2,
    borderWidth: 1,
    borderColor: colors.edge,
  },
  markOfMany: { borderRadius: 4 },
  words: { flexShrink: 1 },
  offWords: { flexShrink: 1, color: colors.offText },
  filters: { flexGrow: 0, marginHorizontal: -space.s4 },
  filtersIn: { gap: space.s2, paddingHorizontal: space.s4 },
  filter: { borderRadius: corners.pill },
});
