import { ink, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Pressable, StyleSheet, View } from "react-native";

import { looks, MIN_TARGET } from "./looks";

export type Choice<V> = { value: V; label: string };

type Shared<V> = {
  /** The question. */
  label: string;
  hint?: string | undefined;
  choices: readonly Choice<V>[];
  problem?: string | null;
  disabled?: boolean;
  /** For when it is above already. A screen reader still says it with each answer. */
  hidesLabel?: boolean;
};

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
      {(choice) => (
        <Chip
          key={String(choice.value)}
          role="radio"
          choice={choice}
          question={shared.label}
          isOn={choice.value === value}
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
      {(choice) => {
        const isOn = values.includes(choice.value);
        const others = values.filter((value) => value !== choice.value);
        return (
          <Chip
            key={String(choice.value)}
            role="checkbox"
            choice={choice}
            question={shared.label}
            isOn={isOn}
            disabled={shared.disabled}
            onPress={() => onChange(isOn ? others : [...values, choice.value])}
          />
        );
      }}
    </Group>
  );
}

function Group<V>({
  label,
  hint,
  choices,
  problem,
  hidesLabel = false,
  children,
}: Shared<V> & { children: (choice: Choice<V>) => React.ReactNode }) {
  return (
    <View style={styles.group}>
      {hidesLabel ? null : (
        <Text variant="bodySmall" style={styles.label}>
          {label}
        </Text>
      )}
      {hint ? (
        <Text variant="bodySmall" emphasis="secondary">
          {hint}
        </Text>
      ) : null}
      <View style={styles.chips}>{choices.map(children)}</View>
      {problem ? (
        <Text variant="bodySmall" style={looks.problem}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

function Chip<V>({
  role,
  choice,
  question,
  isOn,
  disabled = false,
  onPress,
}: {
  role: "radio" | "checkbox";
  choice: Choice<V>;
  question: string;
  isOn: boolean;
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
      style={[styles.chip, isOn ? styles.on : styles.off, disabled && styles.disabled]}
    >
      <Text style={isOn ? looks.light : undefined}>{choice.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.s2 },
  label: { fontWeight: "500" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
  chip: {
    minHeight: MIN_TARGET,
    minWidth: MIN_TARGET,
    maxWidth: "100%",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: space.s3,
    paddingVertical: space.s2,
    borderRadius: 24,
    borderWidth: 1,
  },
  on: { backgroundColor: ink[900], borderColor: ink[900] },
  off: { backgroundColor: "#FFFFFF", borderColor: ink[400] },
  disabled: { opacity: 0.5 },
});
