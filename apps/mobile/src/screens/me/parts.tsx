// What several screens of Me and Records share.

import { t, type CopyKey } from "@familia/copy";
import { mayHaveWorked } from "@familia/sdk";
import { space } from "@familia/tokens";
import { FONTS } from "@familia/ui-mobile";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { findCountries, countryName } from "../../lib/me/countries";
import {
  AskSheet,
  Button,
  Card,
  colors,
  Fact,
  Fold,
  Heading,
  Row,
  Rows,
  Text,
  TextField,
  usePage,
} from "../../ui";

import type { CountryCode } from "@familia/domain";

export { Said } from "../../ui";

export const styles = StyleSheet.create({
  gap: { gap: space.s3 },
  strong: { fontFamily: FONTS.semibold },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
  line: { gap: 2 },
  apart: {
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    paddingTop: space.s3,
    gap: space.s3,
  },
});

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
  if (!large) return <Fact {...{ name, value, about, copies }} />;
  if (!value) return null;
  return (
    <View accessible={!copies} style={styles.line}>
      <Text variant="bodySmall" emphasis="secondary">
        {name}
      </Text>
      <Text selectable={copies} variant="h1">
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

/** A part of a screen with its own title, in a frame. A new one takes `Part` of ui, without one. */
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
 * not work: then it says `why`, and the question stays. It is only red if it is sure that it did not
 * work. Where they may need to look again, because
 * nobody knows whether it worked, use an `AskSheet` with `again`.
 */
export function AskFirst({
  open,
  label,
  title,
  text,
  yes,
  no,
  look,
  opener = "second",
  compact = false,
  still,
  why,
  onYes,
  children,
}: {
  open: string;
  /** More than `open`, for a screen reader. */
  label?: string;
  title: string;
  text?: string;
  yes: string;
  no: string;
  /** `main` for what can be undone, or only ends something. Without it, `danger`. */
  look?: "danger" | "main";
  /** `quiet` for deleting something, below the button that changes it. */
  opener?: "second" | "quiet";
  /** Beside the words of a row. */
  compact?: boolean;
  /** Never move, on emergency pages. */
  still?: boolean;
  why: (err: unknown) => string;
  onYes: () => Promise<unknown>;
  /** More than `text`, below it. */
  children?: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isUnsure, setUnsure] = useState(false);

  async function onPress() {
    setBusy(true);
    setProblem(null);
    setUnsure(false);
    try {
      await onYes();
      setIsOpen(false);
    } catch (err) {
      const words = why(err);
      setProblem(words);
      setUnsure(mayHaveWorked(err));
      AccessibilityInfo.announceForAccessibility(words);
    }
    setBusy(false);
  }

  return (
    <>
      <Button
        look={opener}
        compact={compact}
        label={open}
        {...(label && { accessibilityLabel: label })}
        onPress={() => {
          setProblem(null);
          setUnsure(false);
          setIsOpen(true);
        }}
      />
      <AskSheet
        {...{ isOpen, title, text, yes, no, look, still, busy, problem, isUnsure }}
        onYes={() => void onPress()}
        onNo={() => setIsOpen(false)}
      >
        {children}
      </AskSheet>
    </>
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
    <Fold
      title={title}
      accessibilityLabel={`${label ?? title}, ${t("en", isOpen ? "health.hide" : "health.show")}`}
      isOpen={isOpen}
      onOpen={setIsOpen}
    >
      {children}
    </Fold>
  );
}

/** The name of the field, for the page. */
const FIND = "findCountry";
/** How many are shown for what was typed. */
const MOST_FOUND = 8;

/** One of all countries. There are too many for a list, so they write the first letters. */
export function CountryField({
  label,
  hint,
  value,
  onChange,
  onSearching,
  startsInField = false,
  disabled = false,
}: {
  label: string;
  hint?: CopyKey;
  value: CountryCode | null;
  onChange: (code: CountryCode) => void;
  /** They look for another one now, or no longer: they chose one, or kept the one they had. */
  onSearching?: (isSearching: boolean) => void;
  /** They pressed something to look for one, so they type next. Not where the field is there anyway. */
  startsInField?: boolean;
  disabled?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(value === null);
  const [text, setText] = useState("");
  const found = findCountries(text);
  const { showField } = usePage();
  function search(now: boolean) {
    setText("");
    setIsOpen(now);
    onSearching?.(now);
  }
  // They asked for another one, so the next thing they do is type.
  const isAsked = isOpen && (value !== null || startsInField);
  // The field goes to the top of the page, also once something is found: there is the most room for
  // that between it and the keyboard.
  const isFound = text.trim() !== "";
  useEffect(() => {
    if (isAsked || isFound) showField(FIND, "");
  }, [isAsked, isFound, showField]);
  if (!isOpen && value) {
    return (
      <View style={styles.line}>
        <Text strong>{label}</Text>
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
          onPress={() => search(true)}
        />
      </View>
    );
  }
  return (
    <View style={styles.gap}>
      <TextField
        label={label}
        hint={t("en", "phone.country.find.hint")}
        value={text}
        onChange={setText}
        name={FIND}
        autoCorrect={false}
        disabled={disabled}
      />
      {text.trim() && found.length === 0 ? <Text>{t("en", "phone.country.none")}</Text> : null}
      {found.length > 0 ? (
        <Rows>
          {found.slice(0, MOST_FOUND).map(({ code, name }) => (
            <Row
              key={code}
              title={name}
              onPress={() => {
                if (disabled) return;
                onChange(code);
                search(false);
              }}
            />
          ))}
        </Rows>
      ) : null}
      {value ? (
        <Button
          look="quiet"
          label={t("en", "phone.ui.keep", { name: countryName(value) })}
          onPress={() => search(false)}
        />
      ) : null}
    </View>
  );
}
