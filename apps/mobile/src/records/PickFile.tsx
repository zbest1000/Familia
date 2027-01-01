import { t, type CopyKey } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState, type ReactNode } from "react";
import { AccessibilityInfo, Linking, StyleSheet, View } from "react-native";

import { Button, Card, Icon, ICONS, Question, Row, Rows, Text } from "../ui";
import { colors } from "../ui/looks";

import { hasCamera, pick, throwAway, type Picked, type Way } from "./picked";

const WAYS: { way: Way; label: CopyKey; icon: string }[] = [
  { way: "camera", label: "phone.documents.camera", icon: ICONS.camera },
  { way: "photos", label: "phone.documents.photos", icon: ICONS.photo },
  { way: "files", label: "phone.documents.files", icon: ICONS.file },
];

/** The ways to a file, below what is chosen. The ways stay, for another one. */
export function PickFile({
  name,
  label,
  ways = ["camera", "photos", "files"],
  asJpeg = false,
  problem,
  disabled,
  whyNot = () => null,
  onPick,
  children,
}: {
  name: string;
  /** What it is for, if a page asks for more than one. A screen reader says it with each way. */
  label?: string;
  ways?: Way[];
  /** See `pick`. */
  asJpeg?: boolean;
  problem: string | null;
  disabled: boolean;
  /** In words, if it can't be this one. Then it is thrown away. */
  whyNot?: (file: Picked) => string | null;
  onPick: (file: Picked) => void;
  /** What is chosen now. */
  children?: ReactNode;
}) {
  const [isPicking, setPicking] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const [needsSettings, setNeedsSettings] = useState(false);
  const isOff = disabled || isPicking;

  async function onWay(way: Way) {
    setPicking(true);
    setWhy(null);
    setNeedsSettings(false);
    let failed: string | null = null;
    try {
      const answer = await pick(way, { asJpeg });
      if (answer === "noCamera") {
        failed = t("en", "phone.documents.noCamera");
        setNeedsSettings(true);
      } else if (answer === "wrongType") failed = t("en", "phone.documents.wrongType");
      else if (answer !== "nothing") {
        failed = whyNot(answer);
        if (failed) throwAway(answer);
        else onPick(answer);
      }
    } catch {
      failed = t("en", "phone.documents.notPicked");
    }
    if (failed) AccessibilityInfo.announceForAccessibility(failed);
    setWhy(failed);
    setPicking(false);
  }

  return (
    <Question name={name} label={label ?? t("en", "vault.fileLabel")} problem={why ?? problem}>
      <View style={styles.ways}>
        {children}
        <Rows>
          {WAYS.filter(({ way }) => ways.includes(way))
            .filter(({ way }) => way !== "camera" || hasCamera())
            .map((one) => (
              <Row
                actsHere
                key={one.way}
                title={t("en", one.label)}
                {...(label && { accessibilityLabel: `${label}: ${t("en", one.label)}` })}
                icon={one.icon}
                disabled={isOff}
                onPress={() => void onWay(one.way)}
              />
            ))}
        </Rows>
        {needsSettings ? (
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

/** A file that is chosen, by its name. */
export function Chosen({
  file,
  disabled,
  onDrop,
}: {
  file: Picked;
  disabled: boolean;
  onDrop: () => void;
}) {
  const name = file.hasName ? file.name : t("en", "phone.documents.photo");
  return (
    <Card tone="soft" style={styles.chosen}>
      <View style={styles.line}>
        <Icon lines={ICONS.tick} color={colors.chosenEdge} />
        <Text style={styles.words}>{t("en", "phone.documents.chosen", { name })}</Text>
      </View>
      <Button
        look="quiet"
        label={t("en", "phone.rec.document.dontUse")}
        disabled={disabled}
        onPress={onDrop}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  ways: { gap: space.s3 },
  chosen: { gap: space.s1, paddingBottom: space.s2 },
  line: { flexDirection: "row", gap: space.s3 },
  words: { flexShrink: 1 },
});
