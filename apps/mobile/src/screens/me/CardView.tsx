import { doseOf, t, type CopyKey } from "@familia/copy";
import { shownName, toDial, type EmergencyView } from "@familia/domain";
import { Card, Text } from "@familia/ui-mobile";
import { View } from "react-native";

import { callNumber } from "../../lib/me/call";
import { datesIn } from "../../lib/me/dates";
import { Button, Heading } from "../../ui";

import { styles } from "./parts";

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

/**
 * The emergency card, as everyone sees it: the preview, the card itself and the copy on this
 * phone. As on the website, the most urgent comes first.
 */
export function CardView({ card }: { card: EmergencyView }) {
  const { name, birthDate, bloodType, allergies, medications, conditions, contacts } = card;
  const dates = datesIn(card.country);
  return (
    <Card style={{ gap: 20 }}>
      <View style={styles.line}>
        <Heading>{name ? shownName(name) : t("en", "emergency.card.noName")}</Heading>
        {birthDate ? (
          <Text>{t("en", "emergency.card.born", { date: dates.date(birthDate) })}</Text>
        ) : null}
      </View>
      <List
        title="emergency.card.allergies"
        none="emergency.card.noAllergies"
        lines={allergies.map((one) => ({
          name: one.name,
          details: [one.reaction, severityOf(one.severity), statusOf(one.status), originOf(one)],
        }))}
      />
      <List
        title="emergency.card.medications"
        none="emergency.card.noMedications"
        lines={medications.map((one) => ({
          name: one.name,
          details: [doseOf(one), one.frequency, statusOf(one.status), originOf(one)],
        }))}
      />
      <List
        title="emergency.card.conditions"
        lines={conditions.map((one) => ({
          name: one.name,
          details: [statusOf(one.status), originOf(one)],
        }))}
      />
      <List
        title="emergency.card.bloodType"
        lines={bloodType ? [{ name: bloodType, details: [] }] : []}
      />
      {contacts.length > 0 ? (
        <View style={styles.gap}>
          <Heading level={3}>{t("en", "emergency.card.contacts")}</Heading>
          {contacts.map((one, at) => (
            <View key={at} style={styles.gap}>
              <Line name={shownName(one.name)} details={[one.relation, one.phone]} />
              <Button
                look="second"
                role="link"
                label={t("en", "emergency.card.call", { name: shownName(one.name) })}
                onPress={() => void callNumber(toDial(one.phone))}
              />
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.apart}>
        <Text style={styles.strong}>{t("en", "emergency.card.notVerified")}</Text>
        <Text variant="bodySmall">{t("en", "emergency.card.incomplete")}</Text>
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "emergency.card.updated", { time: dates.moment(card.updatedAt) })}
        </Text>
      </View>
    </Card>
  );
}

type OneLine = { name: string; details: (string | null)[] };

function List({
  title,
  none,
  lines,
}: {
  title: CopyKey;
  /** What to say without any, where people could take silence for "no". */
  none?: CopyKey;
  lines: OneLine[];
}) {
  if (lines.length === 0 && !none) return null;
  return (
    <View style={styles.gap}>
      <Heading level={3}>{t("en", title)}</Heading>
      {lines.length === 0 && none ? <Text>{t("en", none)}</Text> : null}
      {lines.map((line, at) => (
        <Line key={at} {...line} />
      ))}
    </View>
  );
}

function Line({ name, details }: OneLine) {
  const more = details.filter(Boolean).join(" · ");
  return (
    <View accessible style={styles.line}>
      <Text style={styles.strong}>{name}</Text>
      {more ? <Text emphasis="secondary">{more}</Text> : null}
    </View>
  );
}
