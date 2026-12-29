// What several screens of Me and Records share.

import { t, type CopyKey } from "@familia/copy";
import { ink, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { findCountries, countryName } from "../../lib/me/countries";
import { Button, Heading, Problem, TextField } from "../../ui";

import type { CountryCode } from "@familia/domain";

export const styles = StyleSheet.create({
  gap: { gap: space.s3 },
  strong: { fontWeight: "600" },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
  line: { gap: 2 },
  apart: { borderTopWidth: 1, borderTopColor: ink[200], paddingTop: space.s3, gap: space.s3 },
});

/** What became of something, which a screen reader says at once. */
export function Said({ text }: { text: string | null }) {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  return text ? <Text style={styles.strong}>{text}</Text> : null;
}

/** A question and its answer, or a field of a record. Nothing if there is no answer. */
export function Known({
  name,
  value,
  about,
  large = false,
  copies = false,
}: {
  name: string;
  value: string | null | undefined;
  about?: string | null | undefined;
  large?: boolean;
  /** It can be selected, to be copied. */
  copies?: boolean;
}) {
  if (!value) return null;
  return (
    <View accessible={!copies} style={styles.line}>
      <Text variant="bodySmall" emphasis="secondary">
        {name}
      </Text>
      <Text selectable={copies} variant={large ? "h1" : "body"} style={styles.strong}>
        {value}
      </Text>
      {about ? (
        <Text variant="bodySmall" emphasis="secondary">
          {about}
        </Text>
      ) : null}
    </View>
  );
}

/** A part of a screen with its own title, in a frame. */
export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card style={styles.gap}>
      <Heading>{title}</Heading>
      {children}
    </Card>
  );
}

/**
 * A button that asks before it does something that can't be taken back. `onYes` fails if it did
 * not work: then it says `why`, or `failed`, and the question stays.
 */
export function AskFirst({
  open,
  label,
  title,
  text,
  yes,
  no,
  why,
  onYes,
}: {
  open: string;
  /** More than `open`, for a screen reader. */
  label?: string;
  title: string;
  text?: string;
  yes: string;
  no: string;
  why: (err: unknown) => string;
  onYes: () => Promise<unknown>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function onPress() {
    setBusy(true);
    setProblem(null);
    try {
      await onYes();
      setIsOpen(false);
    } catch (err) {
      const words = why(err);
      setProblem(words);
      AccessibilityInfo.announceForAccessibility(words);
    }
    setBusy(false);
  }

  if (!isOpen) {
    return (
      <Button
        look="second"
        label={open}
        {...(label && { accessibilityLabel: label })}
        onPress={() => {
          setProblem(null);
          setIsOpen(true);
          AccessibilityInfo.announceForAccessibility(title);
        }}
      />
    );
  }
  return (
    <View style={styles.apart}>
      <Heading level={3}>{title}</Heading>
      {text ? <Text>{text}</Text> : null}
      <Problem text={problem} />
      <View style={styles.buttons}>
        <Button label={yes} busy={busy} onPress={() => void onPress()} />
        <Button look="second" label={no} disabled={busy} onPress={() => setIsOpen(false)} />
      </View>
    </View>
  );
}

/** A title that shows and hides what is below it. */
export function Folded({
  title,
  label,
  children,
}: {
  title: string;
  label?: string;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <View style={styles.gap}>
      <Button
        look="quiet"
        label={`${title} ${isOpen ? "\u2212" : "+"}`}
        accessibilityLabel={`${label ?? title}, ${t("en", isOpen ? "health.hide" : "health.show")}`}
        onPress={() => setIsOpen(!isOpen)}
      />
      {isOpen ? children : null}
    </View>
  );
}

/** How many are shown for what was typed. */
const MOST_FOUND = 8;

/** One of all countries. There are too many for a list, so they write the first letters. */
export function CountryField({
  label,
  hint,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  hint?: CopyKey;
  value: CountryCode | null;
  onChange: (code: CountryCode) => void;
  disabled?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(value === null);
  const [text, setText] = useState("");
  const found = findCountries(text);
  if (!isOpen && value) {
    return (
      <View style={styles.line}>
        <Text style={{ fontWeight: "500" }}>{label}</Text>
        {hint ? (
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", hint)}
          </Text>
        ) : null}
        <Text>{countryName(value)}</Text>
        <Button
          look="quiet"
          disabled={disabled}
          label={t("en", "phone.country.change")}
          accessibilityLabel={`${t("en", "phone.country.change")}, ${label}: ${countryName(value)}`}
          onPress={() => setIsOpen(true)}
        />
      </View>
    );
  }
  return (
    <View style={styles.gap}>
      <Text style={{ fontWeight: "500" }}>{label}</Text>
      <TextField
        label={t("en", "phone.country.find")}
        hint={t("en", "phone.country.find.hint")}
        value={text}
        onChange={setText}
        autoCorrect={false}
        disabled={disabled}
      />
      {text.trim() && found.length === 0 ? <Text>{t("en", "phone.country.none")}</Text> : null}
      <View style={styles.buttons}>
        {found.slice(0, MOST_FOUND).map(({ code, name }) => (
          <Button
            key={code}
            look="second"
            label={name}
            disabled={disabled}
            onPress={() => {
              onChange(code);
              setText("");
              setIsOpen(false);
            }}
          />
        ))}
      </View>
      {value ? (
        <Button look="quiet" label={t("en", "action.cancel")} onPress={() => setIsOpen(false)} />
      ) : null}
    </View>
  );
}
