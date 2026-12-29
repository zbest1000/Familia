import { doseOf, t, type CopyKey } from "@familia/copy";
import { shownName, toDial, type EmergencyView } from "@familia/domain";
import { space } from "@familia/tokens";
import { LETTERS } from "@familia/ui-mobile";
import { Children, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { callNumber } from "../../lib/me/call";
import { datesIn } from "../../lib/me/dates";
import { inOneLine, keepNumber } from "../../lib/one-line";
import { Button, Card, colors, Heading, ICONS, Tag, Text, useLargeText } from "../../ui";

/** Nothing for "active", which is what everyone expects. */
const statusOf = (status: string): string | null => {
  if (status === "active") return null;
  if (status === "unknown") return t("en", "record.statusNotStated");
  return t("en", `record.status.${status}` as CopyKey);
};

/** Of a record that a doctor wrote through a visit share. The words of `recordMarks`. */
export const originOf = ({ fromClinician }: { fromClinician?: true }): string | null =>
  fromClinician ? t("en", "record.fromClinician") : null;

export const severityOf = (severity: string | null): string | null =>
  severity && severity !== "unknown" ? t("en", `field.severity.${severity}` as CopyKey) : null;

/** What stands out on the card: someone who helps looks for it first. */
const isSevere = (severity: string | null) => severity === "severe" || severity === "anaphylaxis";

/**
 * What the emergency card is written on, and its code: white, with an edge of ink. Nothing else in
 * the app looks like it, so that it is known at once wherever it is.
 */
export function CardFrame({ children }: { children: ReactNode }) {
  return <Card style={styles.frame}>{children}</Card>;
}

/**
 * The emergency card, as everyone sees it: the preview, the card itself, the copy on this phone,
 * and beside its code. As on the website, the most urgent comes first.
 */
export function CardView({
  card,
  isPreview = false,
}: {
  card: EmergencyView;
  /** They only check it: without the buttons, so that nobody is called by mistake. */
  isPreview?: boolean;
}) {
  const { name, birthDate, bloodType, allergies, medications, conditions, contacts } = card;
  const dates = datesIn(card.country);
  const isLarge = useLargeText();
  return (
    <CardFrame>
      <View style={styles.near}>
        <Heading style={LETTERS.h1}>
          {name ? shownName(name) : t("en", "emergency.card.noName")}
        </Heading>
        {birthDate ? (
          <Text>{t("en", "emergency.card.born", { date: dates.date(birthDate) })}</Text>
        ) : null}
      </View>
      <List title="emergency.card.allergies" none="emergency.card.noAllergies">
        {allergies.map((one, at) => (
          <Line
            key={at}
            name={one.name}
            severe={isSevere(one.severity) ? severityOf(one.severity) : null}
            details={[
              one.reaction,
              isSevere(one.severity) ? null : severityOf(one.severity),
              statusOf(one.status),
              originOf(one),
            ]}
          />
        ))}
      </List>
      <List title="emergency.card.medications" none="emergency.card.noMedications">
        {medications.map((one, at) => (
          <Line
            key={at}
            name={one.name}
            details={[doseOf(one), one.frequency, statusOf(one.status), originOf(one)]}
          />
        ))}
      </List>
      <List title="emergency.card.conditions">
        {conditions.map((one, at) => (
          <Line key={at} name={one.name} details={[statusOf(one.status), originOf(one)]} />
        ))}
      </List>
      {bloodType ? (
        <View style={[styles.part, styles.beside]}>
          <Heading level={3}>{t("en", "emergency.card.bloodType")}</Heading>
          <Text variant="h2">{bloodType}</Text>
        </View>
      ) : null}
      <List title="emergency.card.contacts">
        {contacts.map((one, at) => {
          const who = shownName(one.name);
          return (
            <View key={at} style={styles.contact}>
              {/* Someone may read the number aloud, so it is never on two lines if it has room in one. */}
              <Line
                name={who}
                details={isLarge ? [one.relation] : [one.relation, keepNumber(one.phone)]}
                below={isLarge ? one.phone : null}
              />
              {isPreview ? null : (
                <Button
                  look="second"
                  role="link"
                  icon={ICONS.phone}
                  label={t("en", "emergency.card.call", { name: who })}
                  accessibilityLabel={t("en", "phone.help.call", { name: who, phone: one.phone })}
                  onPress={() => void callNumber(toDial(one.phone))}
                  style={styles.wide}
                />
              )}
            </View>
          );
        })}
      </List>
      {/* In full, and as large as the rest: whoever reads the card must not rely on it alone. */}
      <View style={styles.part}>
        <Text strong>{t("en", "emergency.card.notVerified")}</Text>
        <Text>{t("en", "emergency.card.incomplete")}</Text>
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "emergency.card.updated", { time: dates.moment(card.updatedAt) })}
        </Text>
      </View>
    </CardFrame>
  );
}

function List({
  title,
  none,
  children,
}: {
  title: CopyKey;
  /** What to say without any, where people could take silence for "no". */
  none?: CopyKey;
  children: ReactNode;
}) {
  const isEmpty = Children.count(children) === 0;
  if (isEmpty && !none) return null;
  return (
    <View style={styles.part}>
      <Heading level={3}>{t("en", title)}</Heading>
      {isEmpty && none ? <Text>{t("en", none)}</Text> : children}
    </View>
  );
}

function Line({
  name,
  severe = null,
  details,
  below = null,
}: {
  name: string;
  severe?: string | null;
  details: (string | null)[];
  /** On a line of its own. */
  below?: string | null;
}) {
  const more = inOneLine(details);
  return (
    <View accessible style={styles.line}>
      <View style={styles.name}>
        <Text variant="value" style={styles.words}>
          {name}
        </Text>
        {severe ? <Tag look="severe" text={severe} /> : null}
      </View>
      {more ? <Text emphasis="secondary">{more}</Text> : null}
      {below ? <Text emphasis="secondary">{below}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 2, borderColor: colors.text, gap: space.s4 },
  near: { gap: space.s1 },
  part: {
    gap: space.s2,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    paddingTop: space.s4,
  },
  beside: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space.s3,
  },
  line: { gap: 2 },
  name: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.s2 },
  words: { flexShrink: 1 },
  contact: { gap: space.s2, paddingBottom: space.s1 },
  wide: { alignSelf: "stretch" },
});
