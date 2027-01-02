import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";

import { Question, type Asked } from "./field-parts";
import { Icon, ICONS, KindIcon, type Kind } from "./Icon";
import { colors, corners, MIN_TARGET } from "./looks";
import { useReduceMotion, useSignScale } from "./phone";
import { Tag } from "./Tag";

export type Choice<V> = {
  value: V;
  label: string;
  /** A word about it, such as "New", where one answer stands on each line. It goes below if both don't fit. */
  tag?: string | undefined;
  /** What belongs to it, below its words, where one answer stands on each line. */
  hint?: string | undefined;
  /** For the icon of a kind of record in front of it, where one answer stands on each line. */
  kind?: Kind | undefined;
};

type Shared<V> = Asked & {
  choices: readonly Choice<V>[];
  disabled?: boolean;
  /** One on each line, over the whole width. By itself, that is so for up to five long ones. */
  stacked?: boolean;
  /** They stand in one line with fields to type in, so they are as high as those. */
  besideFields?: boolean;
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
          isHigh={shared.besideFields}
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
            isHigh={shared.besideFields}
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
  besideFields: __,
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
  isHigh = false,
  disabled = false,
  onPress,
}: {
  role: "radio" | "checkbox";
  choice: Choice<V>;
  question: string;
  isOn: boolean;
  isStacked: boolean;
  isHigh?: boolean | undefined;
  disabled?: boolean | undefined;
  onPress: () => void;
}) {
  const tick = TICK * useSignScale();
  const label = <Text style={disabled ? styles.offWords : styles.words}>{choice.label}</Text>;
  const words = choice.hint ? (
    <View style={styles.withHint}>
      {label}
      <Text variant="bodySmall" emphasis="secondary" {...(disabled && { style: styles.offWords })}>
        {choice.hint}
      </Text>
    </View>
  ) : (
    label
  );
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={`${question}: ${[choice.label, choice.tag, choice.hint].filter(Boolean).join(", ")}`}
      accessibilityState={{ checked: isOn, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { paddingHorizontal: freeSideOf(tick) },
        isStacked && styles.stacked,
        pressed && styles.pressed,
        isOn && (isStacked ? styles.stackedOn : [styles.on, { paddingHorizontal: sideOf(tick) }]),
        isHigh && styles.asField,
        disabled && styles.off,
      ]}
    >
      {isStacked || isOn ? (
        <View style={[styles.tick, { width: tick }]}>
          {isOn ? (
            <Icon
              grows
              lines={ICONS.tick}
              color={disabled ? colors.offText : colors.chosenEdge}
              size={TICK}
            />
          ) : (
            // Only where they stand below each other: there it has a place of its own.
            <View
              style={[
                styles.mark,
                { width: tick, height: tick },
                role === "checkbox" && styles.markOfMany,
              ]}
            />
          )}
        </View>
      ) : null}
      {choice.kind && isStacked ? (
        <View style={styles.kind}>
          <KindIcon kind={choice.kind} size={36} />
        </View>
      ) : null}
      {choice.tag ? (
        <View style={styles.tagged}>
          {words}
          <Tag text={choice.tag} />
        </View>
      ) : (
        words
      )}
    </Pressable>
  );
}

/**
 * What a list shows, in one line that moves sideways. Only for that, and not for an answer. It
 * goes to the edges of the page, so that the last one is cut off and it is clear that there is more.
 * The chosen one is always seen as a whole, also if something else on the page chose it.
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
  const tick = TICK * useSignScale();
  const { width } = useWindowDimensions();
  const isStill = useReduceMotion();
  const line = useRef<ScrollView>(null);
  const places = useRef(new Map<V, { x: number; width: number }>());
  const seen = useRef({ from: 0, width: 0 });
  const show = useCallback(
    (animated: boolean) => {
      const place = places.current.get(value);
      const { from, width: wide } = seen.current;
      if (!place || wide === 0) return;
      const [least, most] = [place.x + place.width + space.s4 - wide, place.x - space.s4];
      // The nearest place where all of it is seen, with the side of the page beside it.
      const x = Math.max(0, Math.min(most, Math.max(least, from)));
      if (Math.abs(x - from) > 1) line.current?.scrollTo({ x, animated });
    },
    [value],
  );
  useEffect(() => show(!isStill), [show, isStill]);
  return (
    <ScrollView
      ref={line}
      horizontal
      onLayout={({ nativeEvent }) => {
        seen.current.width = nativeEvent.layout.width;
        show(false);
      }}
      onContentSizeChange={() => show(false)}
      onScroll={({ nativeEvent }) => {
        seen.current.from = nativeEvent.contentOffset.x;
      }}
      scrollEventThrottle={16}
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
            onLayout={({ nativeEvent: { layout } }) => {
              places.current.set(choice.value, { x: layout.x, width: layout.width });
              if (isOn) show(false);
            }}
            style={({ pressed }) => [
              styles.chip,
              styles.filter,
              { paddingHorizontal: freeSideOf(tick) },
              { maxWidth: width - 2 * space.s6 },
              pressed && styles.pressed,
              isOn && [styles.on, { paddingHorizontal: sideOf(tick) }],
            ]}
          >
            {isOn ? (
              <View style={[styles.tick, { width: tick }]}>
                <Icon grows lines={ICONS.tick} color={colors.chosenEdge} size={TICK} />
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
/** Beside the tick. With large text a little more, or it would stand in the round edge. */
const sideOf = (tick: number) => 11 + Math.min(3, tick - TICK);
/** And without a tick. */
const freeSideOf = (tick: number) => sideOf(tick) + 1 + (tick + BESIDE_TICK) / 2;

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
    paddingVertical: space.s2,
    borderRadius: corners.answer,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: colors.page,
  },
  on: {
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
  // As `fieldLook`, whose text has the same size. It grows with the text of the phone in the same way.
  asField: { minHeight: 52, paddingVertical: space.s3 },
  pressed: { backgroundColor: colors.soft },
  off: { backgroundColor: colors.off, borderColor: colors.off },
  tick: { marginRight: BESIDE_TICK },
  mark: {
    borderRadius: corners.pill,
    borderWidth: 1,
    borderColor: colors.edge,
  },
  kind: { marginRight: space.s2 },
  markOfMany: { borderRadius: 4 },
  withHint: { flex: 1, gap: 2, paddingVertical: space.s1 },
  words: { flexShrink: 1 },
  tagged: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s2,
    rowGap: space.s1,
  },
  offWords: { flexShrink: 1, color: colors.offText },
  filters: { flexGrow: 0, marginHorizontal: -space.s4 },
  filtersIn: { gap: space.s2, paddingHorizontal: space.s4 },
  filter: { borderRadius: corners.pill },
});
