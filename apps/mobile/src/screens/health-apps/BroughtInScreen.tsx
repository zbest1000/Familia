import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet } from "react-native";

import { api } from "../../lib/api";
import { useLocale } from "../../lib/signed-in";
import { Card, Empty, Heading, Screen, Text, useLoad, WhenLoaded } from "../../ui";

import { byDay, dayInWords, numbersInWords, readingInWords } from "./words";

/** The numbers as they came. Nothing here compares them, or says what they mean. */
export function BroughtInScreen() {
  const locale = useLocale();
  const found = useLoad(() => api.broughtIn(), t("en", "healthApps.broughtIn.loadFailed"));
  return (
    <Screen intro={t("en", "healthApps.broughtIn.intro")}>
      <WhenLoaded of={found}>
        {({ days, measurements }) => (
          <>
            {days.length + measurements.length === 0 ? (
              <Empty text={t("en", "healthApps.broughtIn.none")} />
            ) : null}
            {measurements.length > 0 ? (
              <Card style={styles.card}>
                <Heading level={3}>{t("en", "healthApps.broughtIn.measurements")}</Heading>
                <Text emphasis="secondary">
                  {t("en", "healthApps.broughtIn.measurements.about")}
                </Text>
                {measurements.map(({ id, reading, measuredOn }) => (
                  <Text key={id}>
                    {`${dayInWords(locale, measuredOn)}: ${readingInWords(locale, reading)}`}
                  </Text>
                ))}
              </Card>
            ) : null}
            {byDay(days).map(({ day, app, numbers }) => (
              <Card key={`${day} ${app}`} style={styles.card}>
                <Heading level={3}>{dayInWords(locale, day)}</Heading>
                {numbersInWords(locale, numbers).map((words) => (
                  <Text key={words}>{words}</Text>
                ))}
                <Text variant="bodySmall" emphasis="secondary">
                  {t("en", `healthApps.${app}`)}
                </Text>
              </Card>
            ))}
          </>
        )}
      </WhenLoaded>
    </Screen>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s2 } });
