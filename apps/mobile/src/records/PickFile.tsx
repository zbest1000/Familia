import { t, type CopyKey } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { AccessibilityInfo, Linking, Platform, Pressable, StyleSheet, View } from "react-native";

import { Button, Card, Icon, ICONS, Question, Rows, Text } from "../ui";
import { colors } from "../ui/looks";

import { hasCamera, pick, type Picked, type Way } from "./picked";

const WAYS: { way: Way; label: CopyKey; icon: string }[] = [
  { way: "camera", label: "phone.documents.camera", icon: ICONS.camera },
  { way: "photos", label: "phone.documents.photos", icon: ICONS.photo },
  { way: "files", label: "phone.documents.files", icon: ICONS.file },
];

/** What is chosen, and the ways to a file. The ways stay, for another one. */
export function PickFile({
  name,
  file,
  problem,
  disabled,
  onPick,
}: {
  name: string;
  file: Picked | null;
  problem: string | null;
  disabled: boolean;
  onPick: (file: Picked | null) => void;
}) {
  const [isPicking, setPicking] = useState(false);
  const [why, setWhy] = useState<CopyKey | null>(null);
  const isOff = disabled || isPicking;

  async function onWay(way: Way) {
    setPicking(true);
    setWhy(null);
    let failed: CopyKey | null = null;
    try {
      const answer = await pick(way);
      if (answer === "noCamera") failed = "phone.documents.noCamera";
      else if (answer === "wrongType") failed = "phone.documents.wrongType";
      else if (answer !== "nothing") onPick(answer);
    } catch {
      failed = "phone.documents.notPicked";
    }
    if (failed) AccessibilityInfo.announceForAccessibility(t("en", failed));
    setWhy(failed);
    setPicking(false);
  }

  const chosen = file && (file.hasName ? file.name : t("en", "phone.documents.photo"));
  return (
    <Question name={name} label={t("en", "vault.fileLabel")} problem={why ? t("en", why) : problem}>
      <View style={styles.ways}>
        {chosen ? (
          <Card tone="soft" style={styles.chosen}>
            <View style={styles.line}>
              <Icon lines={ICONS.tick} color={colors.chosenEdge} />
              <Text style={styles.words}>
                {t("en", "phone.documents.chosen", { name: chosen })}
              </Text>
            </View>
            <Button
              look="quiet"
              label={t("en", "phone.documents.takeBack")}
              disabled={isOff}
              onPress={() => onPick(null)}
            />
          </Card>
        ) : null}
        <Rows>
          {WAYS.filter(({ way }) => way !== "camera" || hasCamera()).map((one) => (
            <WayRow
              key={one.way}
              label={t("en", one.label)}
              icon={one.icon}
              disabled={isOff}
              onPress={() => void onWay(one.way)}
            />
          ))}
        </Rows>
        {why === "phone.documents.noCamera" ? (
          <Button
            look="second"
            label={t("en", "phone.documents.settings")}
            onPress={() => void Linking.openSettings()}
          />
        ) : null}
      </View>
    </Question>
  );
}

/** As a `Row`, with a sign that belongs to no kind of record. It does something here, so no arrow. */
function WayRow({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const color = disabled ? colors.offText : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: colors.hairline }}
      style={({ pressed }) => [
        styles.way,
        (disabled || (pressed && Platform.OS === "ios")) && styles.quiet,
      ]}
    >
      <Icon lines={icon} color={color} />
      <Text strong style={{ ...styles.words, color }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ways: { gap: space.s3 },
  chosen: { gap: space.s1, paddingBottom: space.s2 },
  line: { flexDirection: "row", gap: space.s3 },
  words: { flexShrink: 1 },
  way: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s4,
    minHeight: 64,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  quiet: { backgroundColor: colors.soft },
});
